import { removeFile } from '../../services/storage.service.js'
import Message from './message.model.js'

const DAY_MS = 24 * 60 * 60 * 1000
// How long the safety team can still read a message after the sender deleted it (stated in the privacy policy)
const DELETED_MESSAGE_RETENTION_DAYS = 90
const BATCH = 500

/** Erases the text and file of messages deleted more than 90 days ago. Safe to run on several servers at once */
export const purgeDeletedMessages = async (now = Date.now()) => {
  const cutoff = new Date(now - DELETED_MESSAGE_RETENTION_DAYS * DAY_MS)
  const filter = { deletedAt: { $lte: cutoff }, $or: [{ body: { $ne: '' } }, { attachment: { $ne: null } }] }
  let purged = 0
  for (;;) {
    const batch = await Message.find(filter).select('attachment.key').limit(BATCH).lean()
    if (!batch.length) return purged
    // Files first: if erasing them fails, the next run tries again
    await Promise.all(batch.map((m) => removeFile(m.attachment?.key)))
    await Message.updateMany({ _id: { $in: batch.map((m) => m._id) } }, { $set: { body: '', attachment: null, risks: [] } })
    purged += batch.length
    if (batch.length < BATCH) return purged
  }
}
