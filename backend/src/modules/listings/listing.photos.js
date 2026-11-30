import path from 'node:path'
import { LISTING_PHOTO_FOLDER, moveFile } from '../../services/storage.service.js'
import { logger } from '../../utils/logger.js'
import Listing from './listing.model.js'

const OLD_FOLDER = /^public\/listings\//
const BATCH = 100

/**
 * Ad photos saved before photos became private sit in the public folder. This moves them into the private
 * folder a batch at a time, so their links follow the same rules as new photos. Safe to run again.
 */
export const makeOldListingPhotosPrivate = async () => {
  let moved = 0
  // Ads with a photo file that is missing are skipped, so the loop always ends
  const skipped = []
  for (;;) {
    const listings = await Listing.find({ 'photos.key': OLD_FOLDER, _id: { $nin: skipped } }).select('photos').limit(BATCH).lean()
    if (!listings.length) break
    for (const listing of listings) {
      for (const photo of listing.photos.filter((p) => OLD_FOLDER.test(p.key))) {
        const key = `${LISTING_PHOTO_FOLDER}/${path.basename(photo.key)}`
        try {
          await moveFile(photo.key, key)
        } catch {
          // The file is gone; leave the record alone so the ad shows a missing photo, not someone else's
          logger.warn('ad photo could not be moved', { listingId: listing._id.toString(), key: photo.key })
          skipped.push(listing._id)
          continue
        }
        await Listing.updateOne({ _id: listing._id, 'photos._id': photo._id }, { $set: { 'photos.$.key': key } })
        moved += 1
      }
    }
    if (listings.length < BATCH) break
  }
  return moved
}
