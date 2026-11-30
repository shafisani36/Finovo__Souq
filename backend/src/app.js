import express from 'express'
import mongoose from 'mongoose'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'

import { env } from './config/env.js'
import redis from './config/redis.js'
import errorHandler from './middleware/errorHandler.js'
import requestLogger from './middleware/requestLogger.js'
import { PUBLIC_DIR, resolveSignedFile } from './services/storage.service.js'
import authRoutes from './modules/auth/auth.routes.js'
import userRoutes from './modules/users/users.routes.js'
import savedRoutes from './modules/saved/saved.routes.js'
import categoryRoutes from './modules/categories/categories.routes.js'
import listingRoutes, { listingPhotoRouter, searchRouter, sellerRouter } from './modules/listings/listings.routes.js'
import { adminReviewRouter, conversationReviewRouter, sellerReviewRouter } from './modules/reviews/reviews.routes.js'
import { myFollowingRouter, sellerFollowRouter } from './modules/follows/follows.routes.js'
import reportRoutes from './modules/reports/reports.routes.js'
import chatRoutes from './modules/chat/chat.routes.js'
import notificationRoutes from './modules/notifications/notifications.routes.js'
import adminRoutes from './modules/admin/admin.routes.js'
import dashboardRoutes from './modules/dashboard/dashboard.routes.js'
import supportRoutes from './modules/support/support.routes.js'
import settingsRoutes from './modules/settings/settings.routes.js'
import paymentRoutes, { stripeWebhookRouter } from './modules/payments/payments.routes.js'
import storeRoutes, { myStoreRouter } from './modules/stores/stores.routes.js'

const app = express()

// Number of proxies in front of the API (Caddy + nginx in Docker = 2), so rate limits see the real client IP
app.set('trust proxy', env.TRUST_PROXY)
app.use(requestLogger)

app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }))

app.use(cors({
  origin: env.CLIENT_URL,
  credentials: true,
}))

// Needs the raw request body, so it comes before the JSON parser
app.use('/api/v1/payments/stripe/webhook', stripeWebhookRouter)

app.use(express.json({ limit: '100kb' }))
app.use(express.urlencoded({ extended: true, limit: '100kb' }))
app.use(cookieParser())

// Health check
app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Finovo Souq API is running',
  })
})

// Readiness check for the load balancer and Docker: 503 until MongoDB and Redis both answer
app.get('/api/v1/health', async (req, res) => {
  const database = mongoose.connection.readyState === 1
  const cache = redis.status === 'ready'
  res.set('Cache-Control', 'no-store')
  res.status(database && cache ? 200 : 503).json({ success: database && cache, database, cache, uptime: Math.round(process.uptime()) })
})

// Profile photos, store logos and ad photos saved before ad photos became private; file names are random
app.use('/api/v1/files/public', express.static(PUBLIC_DIR, { maxAge: '30d', immutable: true, index: false, dotfiles: 'deny' }))

// Ad photos load only while the ad is live (see listingPhotoRouter)
app.use('/api/v1/files/listings', listingPhotoRouter)

// Chat photos, voice messages and photos of ads that are not live need a valid signed link
app.get('/api/v1/files/private/*path', (req, res) => {
  const filePath = resolveSignedFile(`private/${req.params.path.join('/')}`, req.query.exp, req.query.sig)
  if (!filePath) return res.status(403).json({ success: false, message: 'This link has expired' })
  res.set('Cache-Control', 'private, max-age=3600')
  res.sendFile(filePath, (error) => {
    if (error && !res.headersSent) res.status(404).json({ success: false, message: 'File not found' })
  })
})

// API routes
app.use('/api/v1/auth', authRoutes)
app.use('/api/v1/users', userRoutes)
app.use('/api/v1/users/me/following', myFollowingRouter)
app.use('/api/v1/users/me', savedRoutes)
app.use('/api/v1/categories', categoryRoutes)
app.use('/api/v1/search', searchRouter)
app.use('/api/v1/sellers', sellerReviewRouter)
app.use('/api/v1/sellers', sellerFollowRouter)
app.use('/api/v1/sellers', sellerRouter)
app.use('/api/v1/listings', reportRoutes)
app.use('/api/v1/listings', listingRoutes)
app.use('/api/v1/conversations', conversationReviewRouter)
app.use('/api/v1/conversations', chatRoutes)
app.use('/api/v1/notifications', notificationRoutes)
app.use('/api/v1/payments', paymentRoutes)
app.use('/api/v1/stores/mine', myStoreRouter)
app.use('/api/v1/stores', storeRoutes)
app.use('/api/v1/admin/reviews', adminReviewRouter)
app.use('/api/v1/admin', adminRoutes)
app.use('/api/v1', dashboardRoutes)
app.use('/api/v1/support', supportRoutes)
app.use('/api/v1', settingsRoutes)

app.use('/api', (req, res) => {
  res.status(404).json({ success: false, message: 'Route not found' })
})

// Global error handler (must be last)
app.use(errorHandler)

export default app
