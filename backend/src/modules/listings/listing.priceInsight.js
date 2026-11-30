import Listing from './listing.model.js'

// Fewer comparable ads than this and a "typical price" would be guesswork, so no insight is given
const MIN_COMPARABLE = 5
const MAX_COMPARABLE = 200
// Within 15% of the typical price counts as fair
const FAIR_BAND = 0.15
// Details that change the price of a car, a home or a phone a lot; compared only when the ad has them
const MATCH_KEYS = ['make', 'model', 'brand', 'propertyType', 'bedrooms', 'rentPeriod', 'condition']
const YEAR_RANGE = 2

const median = (sorted) => {
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** The filter for ads that are like this one: same final category, ad type and key details */
const comparableFilter = (listing) => {
  const filter = {
    _id: { $ne: listing._id },
    status: 'published',
    categoryId: listing.categoryId,
    listingType: listing.listingType,
  }
  const attributes = listing.attributes ?? {}
  for (const key of MATCH_KEYS) {
    if (attributes[key] !== undefined && attributes[key] !== '') filter[`attributes.${key}`] = attributes[key]
  }
  const year = Number(attributes.year)
  if (Number.isFinite(year) && year > 0) filter['attributes.year'] = { $gte: year - YEAR_RANGE, $lte: year + YEAR_RANGE }
  return filter
}

const loadPrices = async (filter) => {
  const docs = await Listing.find(filter).sort({ publishedAt: -1 }).limit(MAX_COMPARABLE).select('price').lean()
  return docs.map((d) => d.price).sort((a, b) => a - b)
}

/**
 * How the asking price compares with similar live and sold ads, using the same city when there are
 * enough of them there, and the whole country otherwise. Returns null when there are too few ads to say.
 */
export const getPriceInsight = async (listing) => {
  const filter = comparableFilter(listing)
  let scope = 'city'
  let prices = await loadPrices({ ...filter, city: listing.city })
  if (prices.length < MIN_COMPARABLE) {
    scope = 'country'
    prices = await loadPrices(filter)
  }
  const summary = summarizePrices(prices, listing.price)
  return summary && { ...summary, scope, city: scope === 'city' ? listing.city : null }
}

/** Typical price (median), the middle half of prices and a verdict for the asking price; prices must be sorted */
export const summarizePrices = (prices, price) => {
  if (prices.length < MIN_COMPARABLE) return null
  const typical = Math.round(median(prices))
  const ratio = price / typical
  return {
    verdict: ratio < 1 - FAIR_BAND ? 'below' : ratio > 1 + FAIR_BAND ? 'above' : 'fair',
    typicalPrice: typical,
    low: prices[Math.floor(prices.length * 0.25)],
    high: prices[Math.min(prices.length - 1, Math.floor(prices.length * 0.75))],
    sampleSize: prices.length,
  }
}
