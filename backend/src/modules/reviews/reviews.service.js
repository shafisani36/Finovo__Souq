import mongoose from 'mongoose'
import { publicUrl } from '../../services/storage.service.js'
import User from '../users/user.model.js'
import Message from '../chat/message.model.js'
import Review from './review.model.js'

/** Average rating and count per star for a user; hidden reviews do not count */
export const ratingSummary = async (userId) => {
  const rows = await Review.aggregate([
    { $match: { reviewee: new mongoose.Types.ObjectId(String(userId)), hiddenAt: null } },
    { $group: { _id: '$rating', count: { $sum: 1 } } },
  ])
  const breakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  for (const row of rows) breakdown[row._id] = row.count
  const count = rows.reduce((sum, r) => sum + r.count, 0)
  const total = rows.reduce((sum, r) => sum + r._id * r.count, 0)
  return { average: count ? Math.round((total / count) * 10) / 10 : null, count, breakdown }
}

/** A participant may review the other person once both of them have written in the conversation */
export const canReviewConversation = async (conversation) => {
  const [buyerWrote, sellerWrote] = await Promise.all([
    Message.exists({ conversation: conversation._id, sender: conversation.buyer, deletedAt: null }),
    Message.exists({ conversation: conversation._id, sender: conversation.seller, deletedAt: null }),
  ])
  return Boolean(buyerWrote && sellerWrote)
}

export const toReviewView = (review) => ({
  id: review._id.toString(),
  rating: review.rating,
  tags: review.tags,
  comment: review.comment,
  reviewerRole: review.reviewerRole,
  createdAt: review.createdAt,
  updatedAt: review.updatedAt,
})

/** Public reviews with the reviewer's name and photo only */
export const toPublicReviewViews = async (reviews) => {
  const reviewers = await User.find({ _id: { $in: reviews.map((r) => r.reviewer) } }).select('name avatarKey').lean()
  const byId = new Map(reviewers.map((u) => [u._id.toString(), u]))
  return reviews.map((r) => {
    const reviewer = byId.get(r.reviewer.toString())
    return {
      ...toReviewView(r),
      reviewer: { id: r.reviewer.toString(), name: reviewer?.name ?? 'Former member', avatarUrl: publicUrl(reviewer?.avatarKey) },
    }
  })
}
