import User from '../users/user.model.js'
import mongoose from 'mongoose'
import {
  generateAccessToken,
  generateRefreshToken,
   verifyRefreshToken,
} from '../../services/jwt.service.js'

import {
  createSession,
  revokeSession,
  revokeAllUserSessions,
    rotateSessionToken,
} from '../../services/session.service.js'

import redis from '../../config/redis.js'
import { disconnectUser } from '../../realtime/socket.js'
import { comparePassword } from '../../services/password.service.js'
import ApiError from '../../utils/ApiError.js'
import { notify } from '../../services/notification.service.js'

const createAuthTokens = async (user, req) => {
  const sessionId = new mongoose.Types.ObjectId().toString()

  const refreshToken = generateRefreshToken(
    user._id.toString(),
    sessionId
  )

  const expiresAt = new Date(
    Date.now() + 7 * 24 * 60 * 60 * 1000
  )

  await createSession({
    sessionId,
    userId: user._id,
    refreshToken,
    userAgent: req.get('user-agent'),
    ipAddress: req.ip,
    expiresAt,
  })

  const accessToken = generateAccessToken(
  user._id.toString(),
  sessionId
)

  return {
    accessToken,
    refreshToken,
    sessionId,
  }
}

export const registerUser = async (data, req) => {
  const { name, email, password, phone, accountType = 'buyer' } = data

  const existingUser = await User.findOne({
    email: email.toLowerCase().trim(),
  })

  if (existingUser) {
    throw new ApiError(409, 'Email is already registered')
  }

  const isSeller = accountType === 'seller'
  const user = await User.create({
    name,
    email,
    password,
    phone: phone || null,
    accountType,
    status: isSeller ? 'pending' : 'active',
  })

  // A seller can sign in only after an admin approves the account
  if (isSeller) {
    const admins = await User.find({ role: 'admin', status: 'active' }).select('_id')
    await Promise.all(admins.map((admin) => notify(admin._id, {
      type: 'system',
      title: 'New seller waiting for approval',
      body: `${user.name} (${user.email}) signed up as a seller.`,
      link: '/admin/users?status=pending',
    })))
    return { user: user.toJSON(), pendingApproval: true }
  }

  const tokens = await createAuthTokens(user, req)

  return {
    user: user.toJSON(),
    ...tokens,
  }
}

// Per-account limit on wrong passwords, on top of the per-address limit, so a password cannot be guessed from many addresses
export const MAX_FAILED_LOGINS = 10
const FAILED_LOGIN_WINDOW_SECONDS = 15 * 60
export const failedLoginKey = (email) => `login-fail:${email}`

export const loginUser = async (data, req) => {
  const email = data.email.toLowerCase().trim()
  const failures = Number(await redis.get(failedLoginKey(email))) || 0
  if (failures >= MAX_FAILED_LOGINS) throw new ApiError(429, 'Too many wrong passwords for this account. Try again in 15 minutes or reset your password.')

  const user = await User.findOne({ email }).select('+password')
  // Always compared, even for an unknown email, so the answer time does not reveal which emails exist
  const passwordMatches = await comparePassword(data.password, user?.password)
  if (!user || !passwordMatches) {
    // The window starts at the first wrong password and is not extended by later ones
    await redis.multi().set(failedLoginKey(email), 0, 'EX', FAILED_LOGIN_WINDOW_SECONDS, 'NX').incr(failedLoginKey(email)).exec()
    throw new ApiError(401, 'Invalid email or password')
  }
  await redis.del(failedLoginKey(email))

  // Checked after the password, so the account state is only shown to its owner
  if (user.status !== 'active') {
    throw new ApiError(403, user.status === 'pending'
      ? 'Your seller account is waiting for admin approval. We will email you once it is approved.'
      : 'Your account is suspended')
  }

  const tokens = await createAuthTokens(user, req)

  return {
    user: user.toJSON(),
    ...tokens,
  }
}


export const logoutUser = async (sessionId, userId) => {
  const session = await revokeSession(sessionId, userId)

  if (!session) {
    throw new ApiError(404, 'Session not found or already revoked')
  }

  return {
    message: 'Logged out successfully',
  }
}


export const logoutAllDevices = async (userId) => {
  await revokeAllUserSessions(userId)
  disconnectUser(userId)

  return {
    message: 'All sessions revoked successfully',
  }
}



export const refreshUserTokens = async (refreshToken) => {
  if (!refreshToken) {
    throw new ApiError(401, 'Refresh token is required')
  }

  let payload

  try {
    payload = verifyRefreshToken(refreshToken)
  } catch {
    throw new ApiError(401, 'Invalid or expired refresh token')
  }

  const user = await User.findById(payload.sub)

  if (!user || user.status !== 'active') {
    throw new ApiError(401, 'User not found or inactive')
  }

  const newRefreshToken = generateRefreshToken(
    user._id.toString(),
    payload.sid
  )

  const expiresAt = new Date(
    Date.now() + 7 * 24 * 60 * 60 * 1000
  )

  const rotated = await rotateSessionToken(
    payload.sid,
    refreshToken,
    newRefreshToken,
    expiresAt
  )

  if (!rotated) {
    throw new ApiError(401, 'Refresh token is invalid or already used')
  }

  const accessToken = generateAccessToken(
  user._id.toString(),
  payload.sid
)

  return {
    user: user.toJSON(),
    accessToken,
    refreshToken: newRefreshToken,
  }
}
