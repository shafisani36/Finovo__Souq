import { Router } from 'express'
import { isValidObjectId } from 'mongoose'
import authenticate from '../../middleware/authenticate.js'
import authorize from '../../middleware/authorize.js'
import { writeLimiter } from '../../middleware/rateLimiter.js'
import { notify } from '../../services/notification.service.js'
import asyncHandler from '../../utils/asyncHandler.js'
import ApiResponse from '../../utils/ApiResponse.js'
import ApiError from '../../utils/ApiError.js'
import { getPagination, paginated, toText } from '../../utils/pagination.js'
import { findParticipantConversation } from '../chat/chat.service.js'
import User from '../users/user.model.js'
import Review, { REVIEW_TAGS } from './review.model.js'
import { canReviewConversation, ratingSummary, toPublicReviewViews, toReviewView } from './reviews.service.js'

/* ---------- Reviewing the other person in a conversation (mounted at /api/v1/conversations) ---------- */
export const conversationReviewRouter = Router()
conversationReviewRouter.use(authenticate, authorize('user'))

conversationReviewRouter.get('/:id/review', asyncHandler(async (req, res) => {
  const conversation = await findParticipantConversation(req.params.id, req.user.id)
  const [canReview, review] = await Promise.all([
    canReviewConversation(conversation),
    Review.findOne({ conversation: conversation._id, reviewer: req.user.id }),
  ])
  res.json(new ApiResponse(200, { canReview, review: review ? toReviewView(review) : null }))
}))

// Creates the review, or replaces the one this person already wrote for this conversation
conversationReviewRouter.put('/:id/review', writeLimiter, asyncHandler(async (req, res) => {
  const conversation = await findParticipantConversation(req.params.id, req.user.id)
  if (!(await canReviewConversation(conversation))) throw new ApiError(409, 'You can leave a review once you have both written in this chat')

  const rating = Number(req.body.rating)
  const tags = [...new Set(Array.isArray(req.body.tags) ? req.body.tags.map(String) : [])]
  const comment = toText(req.body.comment)
  const errors = {}
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) errors.rating = 'Choose 1 to 5 stars'
  if (!tags.every((tag) => REVIEW_TAGS.includes(tag))) errors.tags = 'Choose from the listed qualities'
  if (comment.length > 500) errors.comment = 'Reviews can be up to 500 characters'
  if (Object.keys(errors).length) throw ApiError.validation(errors)

  const reviewerRole = conversation.roleOf(req.user.id)
  const reviewee = reviewerRole === 'buyer' ? conversation.seller : conversation.buyer
  const existing = await Review.findOne({ conversation: conversation._id, reviewer: req.user.id })
  if (existing?.hiddenAt) throw new ApiError(409, 'Our team removed your review of this chat, so it cannot be changed')

  const review = await Review.findOneAndUpdate(
    { conversation: conversation._id, reviewer: req.user.id },
    { $set: { rating, tags, comment }, $setOnInsert: { reviewee, listing: conversation.listing, reviewerRole } },
    { upsert: true, returnDocument: 'after', runValidators: true }
  )
  if (!existing) {
    const [reviewer, revieweeUser] = await Promise.all([
      User.findById(req.user.id).select('name').lean(),
      User.findById(reviewee).select('accountType').lean(),
    ])
    await notify(reviewee, {
      type: 'new_review',
      title: 'New review',
      body: `${reviewer?.name ?? 'Someone'} gave you ${rating} out of 5 stars.`,
      // Only sellers have a public page where reviews are listed
      link: revieweeUser?.accountType === 'seller' ? `/sellers/${reviewee}#reviews` : null,
    })
  }
  res.status(existing ? 200 : 201).json(new ApiResponse(existing ? 200 : 201, toReviewView(review), existing ? 'Review updated' : 'Review posted'))
}))

/* ---------- Public reviews of a user (mounted at /api/v1/sellers) ---------- */
export const sellerReviewRouter = Router()

sellerReviewRouter.get('/:id/reviews', asyncHandler(async (req, res) => {
  // Only sellers have a public page; reviews of buyers are never listed
  const seller = isValidObjectId(req.params.id) && (await User.exists({ _id: req.params.id, role: 'user', accountType: 'seller', status: 'active' }))
  if (!seller) throw ApiError.notFound('This seller could not be found')
  const filter = { reviewee: req.params.id, hiddenAt: null }
  const pagination = getPagination(req.query, 10, 30)
  const [reviews, total, summary] = await Promise.all([
    Review.find(filter).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.pageSize),
    Review.countDocuments(filter),
    ratingSummary(req.params.id),
  ])
  res.json(new ApiResponse(200, { ...paginated(await toPublicReviewViews(reviews), total, pagination), summary }))
}))

/* ---------- Team moderation (mounted at /api/v1/admin/reviews) ---------- */
export const adminReviewRouter = Router()
adminReviewRouter.use(authenticate, authorize('admin'))

adminReviewRouter.delete('/:id', asyncHandler(async (req, res) => {
  const review = isValidObjectId(req.params.id) ? await Review.findOne({ _id: req.params.id, hiddenAt: null }) : null
  if (!review) throw ApiError.notFound('Review not found')
  review.hiddenAt = new Date()
  review.hiddenBy = req.user.id
  await review.save()
  res.json(new ApiResponse(200, null, 'Review removed'))
}))
