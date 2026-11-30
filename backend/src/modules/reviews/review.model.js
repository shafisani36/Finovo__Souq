import mongoose from 'mongoose'

export const REVIEW_TAGS = ['responsive', 'friendly', 'reliable', 'as_described']

/**
 * What one person thought of the other after talking about an ad. One review per person per conversation;
 * writing again replaces it. Only people who both wrote in the conversation can review each other.
 */
const reviewSchema = new mongoose.Schema(
  {
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reviewee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true },
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true },
    // The reviewer's side in the conversation, so a profile can show "from a buyer" or "from a seller"
    reviewerRole: { type: String, enum: ['buyer', 'seller'], required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    tags: { type: [{ type: String, enum: REVIEW_TAGS }], default: [] },
    comment: { type: String, trim: true, maxlength: 500, default: '' },
    // Hidden by the team (for example abuse or a fake review); it no longer counts or shows
    hiddenAt: { type: Date, default: null },
    hiddenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
)

reviewSchema.index({ conversation: 1, reviewer: 1 }, { unique: true })
reviewSchema.index({ reviewee: 1, hiddenAt: 1, createdAt: -1 })

const Review = mongoose.model('Review', reviewSchema)

export default Review
