import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { summarizePrices } from '../src/modules/listings/listing.priceInsight.js'

describe('price insight', () => {
  const prices = [40000, 45000, 50000, 52000, 55000, 60000]

  test('gives no verdict when there are too few similar ads', () => {
    assert.equal(summarizePrices([50000, 52000, 55000, 60000], 50000), null)
  })

  test('uses the median as the typical price', () => {
    assert.equal(summarizePrices(prices, 51000).typicalPrice, 51000)
    assert.equal(summarizePrices([10, 20, 30, 40, 1000], 30).typicalPrice, 30)
  })

  test('calls a price within 15% of typical fair, and outside it below or above', () => {
    assert.equal(summarizePrices(prices, 51000).verdict, 'fair')
    assert.equal(summarizePrices(prices, 58000).verdict, 'fair')
    assert.equal(summarizePrices(prices, 40000).verdict, 'below')
    assert.equal(summarizePrices(prices, 70000).verdict, 'above')
  })

  test('reports the middle half of prices', () => {
    const { low, high, sampleSize } = summarizePrices(prices, 51000)
    assert.equal(low, 45000)
    assert.equal(high, 55000)
    assert.equal(sampleSize, 6)
  })
})
