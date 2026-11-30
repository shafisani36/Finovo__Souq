import { Router } from 'express'
import { isValidObjectId } from 'mongoose'
import asyncHandler from '../../utils/asyncHandler.js'
import ApiResponse from '../../utils/ApiResponse.js'
import ApiError from '../../utils/ApiError.js'
import { escapeRegex, getPagination, paginated, pick, toText } from '../../utils/pagination.js'
import { listingPhotoUrl, publicUrl, signedUrl } from '../../services/storage.service.js'
import ModerationLog from '../admin/moderationLog.model.js'
import Listing from '../listings/listing.model.js'
import User from '../users/user.model.js'
import Conversation from './conversation.model.js'
import Message from './message.model.js'

const PAGE_SIZE = 40
const DAY_MS = 24 * 60 * 60 * 1000
const VIEWS = {
  review: { 'review.needed': true },
  flagged: { 'review.flags': { $gt: 0 } },
  voice: { 'review.voiceNotes': { $gt: 0 } },
  all: {},
}

const person = (u) => (u ? { id: u._id.toString(), name: u.name, email: u.email, status: u.status, avatarUrl: publicUrl(u.avatarKey) } : null)

const toAdminConversation = (c) => ({
  id: c._id.toString(),
  listing: c.listing?._id ? { id: c.listing._id.toString(), title: c.listing.title, photoUrl: listingPhotoUrl(c.listing.photos?.[0]?.key, c.listing.status === 'published'), status: c.listing.status } : null,
  buyer: person(c.buyer?._id ? c.buyer : null),
  seller: person(c.seller?._id ? c.seller : null),
  lastMessage: c.lastMessage.preview,
  lastMessageAt: c.lastMessage.at,
  blocked: c.blockedBy.length > 0,
  review: {
    needed: Boolean(c.review?.needed),
    flags: c.review?.flags ?? 0,
    voiceNotes: c.review?.voiceNotes ?? 0,
    lastFlagAt: c.review?.lastFlagAt ?? null,
    reviewedAt: c.review?.reviewedAt ?? null,
  },
  createdAt: c.createdAt,
})

/** The admin sees everything, including what the sender deleted, with links that work for a short time */
const toAdminMessage = (m, buyerId) => ({
  id: m._id.toString(),
  conversationId: m.conversation.toString(),
  senderId: m.sender.toString(),
  senderRole: m.sender.toString() === buyerId ? 'buyer' : 'seller',
  type: m.type,
  body: m.body,
  attachment: m.attachment
    ? { url: signedUrl(m.attachment.key), mime: m.attachment.mime, size: m.attachment.size, width: m.attachment.width ?? null, height: m.attachment.height ?? null, duration: m.attachment.duration ?? null }
    : null,
  offer: m.offer ? { amount: m.offer.amount, status: m.offer.status, answeredAt: m.offer.answeredAt ?? null } : null,
  deleted: Boolean(m.deletedAt),
  deletedAt: m.deletedAt,
  risks: m.risks ?? [],
  createdAt: m.createdAt,
})

const withPeople = (query) =>
  query.populate('buyer', 'name email status avatarKey').populate('seller', 'name email status avatarKey').populate('listing', 'title photos status')

const loadConversation = async (id) => {
  if (!isValidObjectId(id)) throw ApiError.notFound('Conversation not found')
  const conversation = await withPeople(Conversation.findById(id)).lean()
  if (!conversation) throw ApiError.notFound('Conversation not found')
  return conversation
}

/** Chat monitoring for the safety team: every conversation can be read, and risky ones wait for review */
const router = Router()

router.get('/', asyncHandler(async (req, res) => {
  const filter = { ...(pick(VIEWS, req.query.view) ?? VIEWS.review) }
  const q = toText(req.query.q).slice(0, 100)
  if (q) {
    const pattern = { $regex: escapeRegex(q), $options: 'i' }
    const [users, listings] = await Promise.all([
      User.find({ $or: [{ name: pattern }, { email: pattern }] }).select('_id').limit(100).lean(),
      Listing.find({ title: pattern }).select('_id').limit(100).lean(),
    ])
    const userIds = users.map((u) => u._id)
    filter.$or = [{ buyer: { $in: userIds } }, { seller: { $in: userIds } }, { listing: { $in: listings.map((l) => l._id) } }]
  }
  const pagination = getPagination(req.query, 20)
  const [conversations, total] = await Promise.all([
    withPeople(Conversation.find(filter).sort({ 'lastMessage.at': -1 }).skip(pagination.skip).limit(pagination.pageSize)).lean(),
    Conversation.countDocuments(filter),
  ])
  res.json(new ApiResponse(200, paginated(conversations.map(toAdminConversation), total, pagination)))
}))

// Newest page first; ?before=<messageId> loads older messages. Opening a chat is written to the activity log
router.get('/:id/messages', asyncHandler(async (req, res) => {
  const conversation = await loadConversation(req.params.id)
  const filter = { conversation: conversation._id }
  const before = toText(req.query.before)
  if (before) {
    if (!isValidObjectId(before)) throw ApiError.validation({ before: 'Invalid message' })
    filter._id = { $lt: before }
  } else {
    // One entry per admin per chat per day keeps the log readable
    const seenToday = await ModerationLog.exists({ admin: req.user.id, action: 'chat_opened', conversation: conversation._id, createdAt: { $gte: new Date(Date.now() - DAY_MS) } })
    if (!seenToday) {
      await ModerationLog.create({
        admin: req.user.id,
        action: 'chat_opened',
        conversation: conversation._id,
        listing: conversation.listing?._id ?? null,
        reason: `Chat between ${conversation.buyer?.name ?? 'a former member'} and ${conversation.seller?.name ?? 'a former member'}`,
        previousStatus: 'private',
        newStatus: 'read_by_admin',
      })
    }
  }

  const page = await Message.find(filter).sort({ _id: -1 }).limit(PAGE_SIZE + 1).lean()
  const buyerId = conversation.buyer?._id.toString()
  res.json(new ApiResponse(200, {
    conversation: toAdminConversation(conversation),
    items: page.slice(0, PAGE_SIZE).reverse().map((m) => toAdminMessage(m, buyerId)),
    hasMore: page.length > PAGE_SIZE,
  }))
}))

router.post('/:id/reviewed', asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) throw ApiError.notFound('Conversation not found')
  const note = toText(req.body?.note).slice(0, 300)
  const updated = await Conversation.findOneAndUpdate(
    { _id: req.params.id, 'review.needed': true },
    { $set: { 'review.needed': false, 'review.reviewedAt': new Date(), 'review.reviewedBy': req.user.id } },
    { returnDocument: 'after' }
  )
  if (!updated) {
    if (!(await Conversation.exists({ _id: req.params.id }))) throw ApiError.notFound('Conversation not found')
    throw new ApiError(409, 'This chat has already been reviewed')
  }
  await ModerationLog.create({
    admin: req.user.id,
    action: 'chat_reviewed',
    conversation: updated._id,
    listing: updated.listing,
    reason: note || null,
    previousStatus: 'needs_review',
    newStatus: 'reviewed',
  })
  res.json(new ApiResponse(200, toAdminConversation(await withPeople(Conversation.findById(updated._id)).lean()), 'Chat marked as reviewed'))
}))

export default router
