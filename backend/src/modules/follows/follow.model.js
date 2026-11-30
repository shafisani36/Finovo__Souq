import mongoose from 'mongoose'

/** A member who wants to hear about new ads from a seller */
const followSchema = new mongoose.Schema(
  {
    follower: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
)

followSchema.index({ follower: 1, seller: 1 }, { unique: true })
followSchema.index({ seller: 1 })
followSchema.index({ follower: 1, createdAt: -1 })

const Follow = mongoose.model('Follow', followSchema)

export default Follow
