import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { escapeRegex, getPagination, pick, toText } from '../src/utils/pagination.js'

describe('request helpers', () => {
  test('pick reads only the listed options', () => {
    const SORTS = { newest: { createdAt: -1 } }
    assert.deepEqual(pick(SORTS, 'newest'), { createdAt: -1 })
    for (const key of ['constructor', '__proto__', 'toString', 'hasOwnProperty', undefined, ['newest'], { newest: 1 }]) assert.equal(pick(SORTS, key), undefined)
  })

  test('page size is capped and bad numbers fall back', () => {
    assert.deepEqual(getPagination({ page: '3', pageSize: '10' }), { page: 3, pageSize: 10, skip: 20 })
    assert.equal(getPagination({ pageSize: '100000' }).pageSize, 48, 'nobody can ask for the whole collection')
    assert.deepEqual(getPagination({ page: '-5', pageSize: 'abc' }), { page: 1, pageSize: 12, skip: 0 })
  })

  test('text input ignores anything that is not a string', () => {
    assert.equal(toText('  hi  '), 'hi')
    assert.equal(toText({ $ne: null }), '')
    assert.equal(toText(['a']), '')
  })

  test('search text cannot inject regular expression syntax', () => {
    const pattern = new RegExp(escapeRegex('a.*(b|c)+$'))
    assert.ok(pattern.test('a.*(b|c)+$'))
    assert.ok(!pattern.test('aXXb'))
  })
})
