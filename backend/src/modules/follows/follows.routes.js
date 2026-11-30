import { Router } from 'express'
import mongoose, { isValidObjectId } from 'mongoose'
import authenticate from '../../middleware/authenticate.js'
import authorize from '../../middleware/authorize.js'
import { writeLimiter } from '../../middleware/rateLimiter.js'
import { notify } from '../../services/notification.service.js'
import { publicUrl } from '../../services/storage.service.js'
import asyncHandler from '../../utils/asyncHandler.js'
import ApiResponse from '../../utils/ApiResponse.js'
import ApiError from '../../utils/ApiError.js'
import { getPagination, paginated } from '../../utils/pagination.js'
import Listing, { PUBLIC_FILTER } from '../listings/listing.model.js'
import Store from '../stores/store.model.js'
import User from '../users/user.model.js'
import Follow from './follow.model.js'

const BATCH_SIZE = 500

const findFollowableSeller = async (id) => {
  const seller = isValidObjectId(id) ? await User.exists({ _id: id, role: 'user', accountType: 'seller', status: 'active' }) : null
  if (!seller) throw ApiError.notFound('This seller could not be found')
  return seller._id
}

/* ---------- Follow or unfollow a seller (mounted at /api/v1/sellers) ---------- */
export const sellerFollowRouter = Router()

sellerFollowRouter.post('/:id/follow', authenticate, authorize('user'), writeLimiter, asyncHandler(async (req, res) => {
  const sellerId = await findFollowableSeller(req.params.id)
  if (sellerId.toString() === req.user.id) throw new ApiError(409, 'You cannot follow yourself')
  await Follow.updateOne({ follower: req.user.id, seller: sellerId }, { $setOnInsert: { follower: req.user.id, seller: sellerId } }, { upsert: true })
  res.json(new ApiResponse(200, { following: true, followers: await Follow.countDocuments({ seller: sellerId }) }, 'Following'))
}))

sellerFollowRouter.delete('/:id/follow', authenticate, authorize('user'), writeLimiter, asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) throw ApiError.notFound('This seller could not be found')
  await Follow.deleteOne({ follower: req.user.id, seller: req.params.id })
  res.json(new ApiResponse(200, { following: false, followers: await Follow.countDocuments({ seller: req.params.id }) }, 'Unfollowed'))
}))

/* ---------- Sellers I follow (mounted at /api/v1/users/me/following) ---------- */
export const myFollowingRouter = Router()
myFollowingRouter.use(authenticate, authorize('user'))

myFollowingRouter.get('/', asyncHandler(async (req, res) => {
  const pagination = getPagination(req.query, 20, 50)
  const [follows, total] = await Promise.all([
    Follow.find({ follower: req.user.id }).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.pageSize).lean(),
    Follow.countDocuments({ follower: req.user.id }),
  ])
  const sellerIds = follows.map((f) => f.seller)
  const [sellers, stores, counts] = await Promise.all([
    User.find({ _id: { $in: sellerIds } }).select('name city avatarKey status').lean(),
    Store.find({ owner: { $in: sellerIds }, status: 'verified' }).select('owner name slug logoKey').lean(),
    Listing.aggregate([{ $match: { ...PUBLIC_FILTER, seller: { $in: sellerIds.map((id) => new mongoose.Types.ObjectId(String(id))) } } }, { $group: { _id: '$seller', count: { $sum: 1 } } }]),
  ])
  const sellerById = new Map(sellers.map((s) => [s._id.toString(), s]))
  const storeByOwner = new Map(stores.map((s) => [s.owner.toString(), s]))
  const countById = new Map(counts.map((c) => [c._id.toString(), c.count]))

  const items = follows.map((f) => {
    const id = f.seller.toString()
    const seller = sellerById.get(id)
    const store = storeByOwner.get(id)
    return {
      id,
      name: seller?.name ?? 'Former member',
      city: seller?.city ?? null,
      avatarUrl: publicUrl(store?.logoKey ?? seller?.avatarKey),
      // A suspended or deleted seller stays in the list so it can be unfollowed, but has no page to open
      available: seller?.status === 'active',
      activeListings: countById.get(id) ?? 0,
      store: store ? { name: store.name, slug: store.slug } : null,
      followedAt: f.createdAt,
    }
  })
  res.json(new ApiResponse(200, paginated(items, total, pagination)))
}))

/** Tells everyone who follows the seller that a new ad is live; runs once, on the ad's first approval */
export const alertFollowers = async (listing) => {
  const seller = await User.findById(listing.seller).select('name').lean()
  const cursor = Follow.find({ seller: listing.seller }).select('follower').lean().cursor({ batchSize: BATCH_SIZE })
  for await (const follow of cursor) {
    await notify(follow.follower, {
      type: 'followed_seller_ad',
      title: `New ad from ${seller?.name ?? 'a seller you follow'}`,
      body: listing.title,
      link: `/listings/${listing._id}`,
    })
  }
}
