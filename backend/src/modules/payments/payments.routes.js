import express, { Router } from 'express'
import authenticate from '../../middleware/authenticate.js'
import authorize from '../../middleware/authorize.js'
import { writeLimiter } from '../../middleware/rateLimiter.js'
import { paymentsAvailable } from '../../services/stripe.service.js'
import asyncHandler from '../../utils/asyncHandler.js'
import ApiResponse from '../../utils/ApiResponse.js'
import ApiError from '../../utils/ApiError.js'
import { env } from '../../config/env.js'
import User from '../users/user.model.js'
import mongoose, { isValidObjectId } from 'mongoose'
import { getPagination, paginated } from '../../utils/pagination.js'
import Payment from './payment.model.js'
import { buildInvoice, confirmCheckout, handleStripeEvent, startPromotionCheckout, toPaymentView } from './payments.service.js'

const router = Router()

router.post('/promotions', authenticate, authorize('user'), writeLimiter, asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id).select('email')
  if (!user) throw ApiError.notFound('User not found')
  res.status(201).json(new ApiResponse(201, await startPromotionCheckout(user, req.body.listingId, req.body.days), 'Payment page ready'))
}))

router.get('/promotions/confirm', authenticate, asyncHandler(async (req, res) => {
  res.json(new ApiResponse(200, await confirmCheckout(req.user.id, req.query.session_id)))
}))

// The seller's own promotion payments, newest first; checkouts never finished are left out
const SHOWN_TO_SELLER = ['paid', 'approved', 'refunded', 'failed']

router.get('/mine', authenticate, authorize('user'), asyncHandler(async (req, res) => {
  const filter = { user: req.user.id, status: { $in: SHOWN_TO_SELLER } }
  const pagination = getPagination(req.query, 20)
  const [payments, total, totals] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.pageSize).populate('listing', 'title').lean(),
    Payment.countDocuments(filter),
    Payment.aggregate([
      { $match: { user: new mongoose.Types.ObjectId(req.user.id), status: { $in: SHOWN_TO_SELLER } } },
      { $group: { _id: '$status', count: { $sum: 1 }, amount: { $sum: '$amount' } } },
    ]),
  ])
  const sum = (statuses) => totals.filter((r) => statuses.includes(r._id)).reduce((acc, r) => acc + r.amount, 0) / 100
  res.json(new ApiResponse(200, {
    ...paginated(payments.map(toPaymentView), total, pagination),
    totals: { spent: sum(['paid', 'approved']), refunded: sum(['refunded']), waiting: totals.find((r) => r._id === 'paid')?.count ?? 0 },
  }))
}))

// A printable copy of one of the seller's own invoices
router.get('/:id/invoice', authenticate, authorize('user'), asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) throw ApiError.notFound('Invoice not found')
  const payment = await Payment.findOne({ _id: req.params.id, user: req.user.id, invoiceNumber: { $ne: null } }).populate('listing', 'title')
  if (!payment) throw ApiError.notFound('Invoice not found')
  const user = await User.findById(req.user.id).select('name email').lean()
  const { subject, html } = buildInvoice(payment, user, payment.listing?.title ?? 'Removed ad')
  res.json(new ApiResponse(200, { invoiceNumber: payment.invoiceNumber, subject, html }))
}))

export default router

/** Mounted before express.json(): Stripe signs the exact bytes it sent */
export const stripeWebhookRouter = Router()

stripeWebhookRouter.post('/', express.raw({ type: 'application/json', limit: '1mb' }), asyncHandler(async (req, res) => {
  if (!paymentsAvailable() || !env.STRIPE_WEBHOOK_SECRET) throw new ApiError(503, 'Payments are not configured')
  await handleStripeEvent(req.body, req.get('stripe-signature'))
  res.json({ received: true })
}))
