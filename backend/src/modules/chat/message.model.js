import mongoose from 'mongoose'

const messageSchema = new mongoose.Schema(
  {
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['text', 'image', 'voice', 'offer'], default: 'text' },
    body: { type: String, trim: true, maxlength: 2000, default: '' },
    // Chat files are private: they are only reachable through short-lived signed links
    attachment: {
      type: new mongoose.Schema({ key: String, mime: String, size: Number, width: Number, height: Number, duration: Number }, { _id: false }),
      default: null,
    },
    // A buyer's price offer; only the seller can accept or decline it, only the buyer can withdraw it
    offer: {
      type: new mongoose.Schema(
        {
          amount: { type: Number, required: true, min: 1 },
          status: { type: String, enum: ['pending', 'accepted', 'declined', 'withdrawn'], default: 'pending' },
          answeredAt: { type: Date, default: null },
        },
        { _id: false }
      ),
      default: null,
    },
    // Scam signs found in the text (see chat.safety.js); the other person sees a warning
    risks: { type: [String], default: undefined },
    // A deleted message is hidden from both people at once; the safety team can still read it until it is purged
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
)

messageSchema.index({ conversation: 1, _id: -1 })
messageSchema.index({ deletedAt: 1 }, { partialFilterExpression: { deletedAt: { $type: 'date' } } })

const Message = mongoose.model('Message', messageSchema)

export default Message
