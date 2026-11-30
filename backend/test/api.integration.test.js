/**
 * End-to-end API checks against a real MongoDB and Redis.
 * Runs only when TEST_MONGODB_URI is set (CI sets it); the test database is wiped first, so never point it at real data.
 */
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'

const enabled = Boolean(process.env.TEST_MONGODB_URI)

describe('API', { skip: !enabled && 'Set TEST_MONGODB_URI to run the integration tests' }, () => {
  let request, mongoose, redis, User, Listing, Category, runExpiryJob
  const PASSWORD = 'Test@12345'
  const tokens = {}
  let cars, electronics, listingId, conversationId

  const as = (who) => ({ Authorization: `Bearer ${tokens[who]}` })
  const login = async (email) => {
    const res = await request.post('/api/v1/auth/login').send({ email, password: PASSWORD })
    return res
  }

  before(async () => {
    if (!/test/i.test(process.env.TEST_MONGODB_URI)) throw new Error('TEST_MONGODB_URI must point at a database whose name contains "test"')
    const supertest = (await import('supertest')).default
    const { default: app } = await import('../src/app.js')
    mongoose = (await import('mongoose')).default
    redis = (await import('../src/config/redis.js')).default
    User = (await import('../src/modules/users/user.model.js')).default
    Listing = (await import('../src/modules/listings/listing.model.js')).default
    Category = (await import('../src/modules/categories/category.model.js')).default
    ;({ runExpiryJob } = await import('../src/modules/listings/listing.expiry.js'))
    const { ensureDefaultCategories } = await import('../src/modules/categories/category.seed.js')
    const { invalidateCategoryTree } = await import('../src/modules/categories/category.tree.js')

    await mongoose.connect(process.env.MONGODB_URI)
    await mongoose.connection.dropDatabase()
    await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).syncIndexes()))
    await redis.connect()
    await redis.flushdb()
    invalidateCategoryTree()
    await ensureDefaultCategories()
    cars = await Category.findOne({ slug: 'cars' }).lean()
    electronics = await Category.findOne({ slug: 'electronics' }).lean()
    request = supertest(app)

    await User.create({ name: 'Test Admin', email: 'admin@test.local', password: PASSWORD, role: 'admin' })
  })

  after(async () => {
    await mongoose?.disconnect()
    await redis?.quit()
    const { rm } = await import('node:fs/promises')
    await rm(process.env.UPLOAD_DIR, { recursive: true, force: true })
  })

  test('health check reports MongoDB and Redis', async () => {
    const res = await request.get('/api/v1/health')
    assert.equal(res.status, 200)
    assert.equal(res.body.database, true)
    assert.equal(res.body.cache, true)
  })

  test('buyers sign in at once; sellers wait for approval', async () => {
    const buyer = await request.post('/api/v1/auth/register').send({ name: 'Buyer One', email: 'buyer@test.local', password: PASSWORD })
    assert.equal(buyer.status, 201)
    assert.ok(buyer.body.data.accessToken)
    tokens.buyer = buyer.body.data.accessToken

    const other = await request.post('/api/v1/auth/register').send({ name: 'Buyer Two', email: 'other@test.local', password: PASSWORD })
    tokens.other = other.body.data.accessToken

    const badPhone = await request.post('/api/v1/auth/register').send({ name: 'Seller One', email: 'seller@test.local', password: PASSWORD, accountType: 'seller', phone: '12345' })
    assert.equal(badPhone.status, 400, 'a phone number must be a Saudi mobile')

    const seller = await request.post('/api/v1/auth/register').send({ name: 'Seller One', email: 'seller@test.local', password: PASSWORD, accountType: 'seller', phone: '+966512345678' })
    assert.equal(seller.status, 201)
    assert.equal(seller.body.data.pendingApproval, true)
    assert.equal(seller.body.data.accessToken, undefined)

    const blocked = await login('seller@test.local')
    assert.equal(blocked.status, 403)

    const wrong = await request.post('/api/v1/auth/login').send({ email: 'seller@test.local', password: 'Wrong@12345' })
    assert.equal(wrong.status, 401, 'a wrong password must not reveal the account state')
  })

  test('an account locks after too many wrong passwords, from any address', async () => {
    const { MAX_FAILED_LOGINS, failedLoginKey } = await import('../src/modules/auth/auth.service.js')
    const login = (password) => request.post('/api/v1/auth/login').send({ email: 'buyer@test.local', password })
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) assert.equal((await login('Wrong@12345')).status, 401)
    const locked = await login(PASSWORD)
    assert.equal(locked.status, 429, 'even the right password waits until the lock ends')
    assert.equal((await request.post('/api/v1/auth/login').send({ email: 'nobody@test.local', password: 'Wrong@12345' })).status, 401, 'other accounts are not affected')
    await redis.del(failedLoginKey('buyer@test.local'))
    const ok = await login(PASSWORD)
    assert.equal(ok.status, 200)
    assert.equal(await redis.get(failedLoginKey('buyer@test.local')), null, 'a successful sign-in clears the count')
  })

  test('an admin approves the seller', async () => {
    tokens.admin = (await login('admin@test.local')).body.data.accessToken
    const pending = await request.get('/api/v1/admin/users?status=pending').set(as('admin'))
    assert.equal(pending.status, 200)
    const seller = pending.body.data.items.find((u) => u.email === 'seller@test.local')
    assert.ok(seller)
    assert.equal(seller.password, undefined)

    const approved = await request.post(`/api/v1/admin/users/${seller.id}/approve`).set(as('admin'))
    assert.equal(approved.status, 200)
    assert.equal(approved.body.data.user.status, 'active')

    const res = await login('seller@test.local')
    assert.equal(res.status, 200)
    tokens.seller = res.body.data.accessToken
  })

  test('only admins reach admin routes', async () => {
    assert.equal((await request.get('/api/v1/admin/users').set(as('buyer'))).status, 403)
    assert.equal((await request.get('/api/v1/admin/users')).status, 401)
  })

  test('ads go only into final categories, and only sellers can post', async () => {
    const ad = {
      listingType: 'sale',
      title: 'Toyota Camry 2021 full option',
      description: 'Single owner, full service history at the agency, no accidents.',
      price: 72000,
      city: 'Riyadh',
      district: 'Al Olaya',
      attributes: { make: 'Toyota', model: 'Camry', year: 2021, mileage: 40000, transmission: 'Automatic', condition: 'Used' },
    }
    const parent = await request.post('/api/v1/listings').set(as('seller')).send({ ...ad, categoryId: electronics._id.toString() })
    assert.equal(parent.status, 400)

    const buyer = await request.post('/api/v1/listings').set(as('buyer')).send({ ...ad, categoryId: cars._id.toString() })
    assert.equal(buyer.status, 403)

    const created = await request.post('/api/v1/listings').set(as('seller')).send({ ...ad, categoryId: cars._id.toString() })
    assert.equal(created.status, 201)
    assert.equal(created.body.data.status, 'draft')
    assert.deepEqual(created.body.data.categoryTrail.map((c) => c.slug), ['vehicles', 'cars'])
    listingId = created.body.data.id

    const noPhoto = await request.post(`/api/v1/listings/${listingId}/submit`).set(as('seller'))
    assert.equal(noPhoto.status, 400)

    // Photo uploads are covered by sharp; here a stored photo is enough
    await Listing.updateOne({ _id: listingId }, { $push: { photos: { key: 'public/listings/test.webp', width: 800, height: 600 } } })
    const submitted = await request.post(`/api/v1/listings/${listingId}/submit`).set(as('seller'))
    assert.equal(submitted.status, 200)
    assert.equal(submitted.body.data.status, 'pending_review')
  })

  test('ads in review are private until approved', async () => {
    assert.equal((await request.get(`/api/v1/listings/${listingId}`)).status, 404)
    const approved = await request.post(`/api/v1/admin/listings/${listingId}/approve`).set(as('admin'))
    assert.equal(approved.status, 200)
    assert.equal(approved.body.data.status, 'published')
    assert.ok(approved.body.data.expiresAt)

    const history = await request.get('/api/v1/admin/history').set(as('admin'))
    assert.equal(history.body.data.items[0].action, 'listing_approved')
  })

  test('search covers the whole branch and category filters', async () => {
    const byParent = await request.get('/api/v1/search/listings?category=vehicles')
    assert.equal(byParent.body.data.total, 1)
    assert.equal((await request.get('/api/v1/search/listings?category=cars&f_make=Toyota&f_year_min=2020')).body.data.total, 1)
    assert.equal((await request.get('/api/v1/search/listings?category=cars&f_make=Honda')).body.data.total, 0)
    assert.equal((await request.get('/api/v1/search/listings?category=property')).body.data.total, 0)
    const seller = byParent.body.data.items[0].seller
    assert.equal(seller.email, undefined)
    assert.equal(seller.phone, undefined)
  })

  test('chat is private to its two participants', async () => {
    const started = await request.post('/api/v1/conversations').set(as('buyer')).send({ listingId })
    assert.equal(started.status, 200)
    conversationId = started.body.data.id

    const sent = await request.post(`/api/v1/conversations/${conversationId}/messages`).set(as('buyer')).send({ body: 'Is it still available?' })
    assert.equal(sent.status, 201)

    const sellerView = await request.get(`/api/v1/conversations/${conversationId}/messages`).set(as('seller'))
    assert.equal(sellerView.status, 200)
    assert.equal(sellerView.body.data.items[0].body, 'Is it still available?')

    assert.equal((await request.get(`/api/v1/conversations/${conversationId}/messages`).set(as('other'))).status, 404)
    assert.equal((await request.post('/api/v1/conversations').set(as('seller')).send({ listingId })).status, 409)
  })

  test('the safety team can read every chat, including deleted messages', async () => {
    const DAY_MS = 24 * 60 * 60 * 1000
    const risky = await request.post(`/api/v1/conversations/${conversationId}/messages`).set(as('seller')).send({ body: 'Send the deposit to my WhatsApp 0551234567' })
    assert.equal(risky.status, 201)
    assert.deepEqual(risky.body.data.risks, ['payment', 'off_platform'])
    assert.equal((await request.delete(`/api/v1/conversations/${conversationId}/messages/${risky.body.data.id}`).set(as('seller'))).status, 200)

    const buyerThread = await request.get(`/api/v1/conversations/${conversationId}/messages`).set(as('buyer'))
    const hidden = buyerThread.body.data.items.find((m) => m.id === risky.body.data.id)
    assert.equal(hidden.deleted, true)
    assert.equal(hidden.body, '')
    const inbox = await request.get('/api/v1/conversations').set(as('buyer'))
    assert.equal(inbox.body.data.find((c) => c.id === conversationId).lastMessage, 'Message deleted', 'the inbox preview hides deleted text')

    assert.equal((await request.get('/api/v1/admin/conversations').set(as('seller'))).status, 403)
    const queue = await request.get('/api/v1/admin/conversations?view=review').set(as('admin'))
    assert.equal(queue.status, 200)
    const row = queue.body.data.items.find((c) => c.id === conversationId)
    assert.ok(row, 'a chat with scam signs waits for review')
    assert.equal(row.review.flags, 1)
    assert.equal(row.buyer.email, 'buyer@test.local')
    const search = await request.get('/api/v1/admin/conversations?view=all&q=buyer@test').set(as('admin'))
    assert.ok(search.body.data.items.some((c) => c.id === conversationId))

    const thread = await request.get(`/api/v1/admin/conversations/${conversationId}/messages`).set(as('admin'))
    assert.equal(thread.status, 200)
    const kept = thread.body.data.items.find((m) => m.id === risky.body.data.id)
    assert.equal(kept.deleted, true)
    assert.match(kept.body, /WhatsApp/, 'the admin still sees what was deleted')
    assert.equal(kept.senderRole, 'seller')
    await request.get(`/api/v1/admin/conversations/${conversationId}/messages`).set(as('admin'))
    const log = await request.get('/api/v1/admin/history?type=chats').set(as('admin'))
    assert.equal(log.body.data.items.filter((e) => e.action === 'chat_opened').length, 1, 'opening a chat is logged once a day')

    const reviewed = await request.post(`/api/v1/admin/conversations/${conversationId}/reviewed`).set(as('admin'))
    assert.equal(reviewed.status, 200)
    assert.equal(reviewed.body.data.review.needed, false)
    assert.equal((await request.post(`/api/v1/admin/conversations/${conversationId}/reviewed`).set(as('admin'))).status, 409)

    const { purgeDeletedMessages } = await import('../src/modules/chat/chat.retention.js')
    assert.equal(await purgeDeletedMessages(), 0, 'deleted messages are kept for 90 days')
    assert.equal(await purgeDeletedMessages(Date.now() + 91 * DAY_MS), 1)
    const afterPurge = await request.get(`/api/v1/admin/conversations/${conversationId}/messages`).set(as('admin'))
    assert.equal(afterPurge.body.data.items.find((m) => m.id === risky.body.data.id).body, '')
  })

  test('buyers make offers that only the seller can answer', async () => {
    const base = `/api/v1/conversations/${conversationId}`
    assert.equal((await request.post(`${base}/offers`).set(as('seller')).send({ amount: 70000 })).status, 403)
    assert.equal((await request.post(`${base}/offers`).set(as('buyer')).send({ amount: 90000 })).status, 400, 'no offer above the asking price')
    assert.equal((await request.post(`${base}/offers`).set(as('buyer')).send({ amount: 650.5 })).status, 400)

    const first = await request.post(`${base}/offers`).set(as('buyer')).send({ amount: 65000 })
    assert.equal(first.status, 201)
    assert.deepEqual(first.body.data.offer, { amount: 65000, status: 'pending', answeredAt: null })
    const second = await request.post(`${base}/offers`).set(as('buyer')).send({ amount: 68000 })
    const thread = await request.get(`${base}/messages`).set(as('seller'))
    assert.equal(thread.body.data.items.find((m) => m.id === first.body.data.id).offer.status, 'withdrawn', 'a new offer replaces the waiting one')

    assert.equal((await request.patch(`${base}/offers/${second.body.data.id}`).set(as('buyer')).send({ action: 'accept' })).status, 403)
    assert.equal((await request.patch(`${base}/offers/${second.body.data.id}`).set(as('seller')).send({ action: 'raise' })).status, 400)
    const accepted = await request.patch(`${base}/offers/${second.body.data.id}`).set(as('seller')).send({ action: 'accept' })
    assert.equal(accepted.status, 200)
    assert.equal(accepted.body.data.offer.status, 'accepted')
    assert.equal((await request.patch(`${base}/offers/${second.body.data.id}`).set(as('seller')).send({ action: 'decline' })).status, 409)

    const inbox = await request.get('/api/v1/conversations').set(as('seller'))
    assert.equal(inbox.body.data.find((c) => c.id === conversationId).lastMessage, 'Offer: SAR 68,000')
    const Notification = (await import('../src/modules/notifications/notification.model.js')).default
    const buyer = await User.findOne({ email: 'buyer@test.local' })
    assert.ok(await Notification.exists({ user: buyer._id, type: 'offer_answered' }))
  })

  test('reviews need both people to have written, and the team can remove them', async () => {
    const base = `/api/v1/conversations/${conversationId}`
    const sellerId = (await User.findOne({ email: 'seller@test.local' }))._id.toString()
    // The seller's only message so far was deleted, so the two have not both written yet
    assert.equal((await request.get(`${base}/review`).set(as('buyer'))).body.data.canReview, false)
    assert.equal((await request.put(`${base}/review`).set(as('buyer')).send({ rating: 5 })).status, 409)
    assert.equal((await request.get(`${base}/review`).set(as('other'))).status, 404)

    await request.post(`${base}/messages`).set(as('seller')).send({ body: 'Deal, see you tomorrow' })
    assert.equal((await request.put(`${base}/review`).set(as('buyer')).send({ rating: 6 })).status, 400)
    assert.equal((await request.put(`${base}/review`).set(as('buyer')).send({ rating: 4, tags: ['made_up'] })).status, 400)
    const posted = await request.put(`${base}/review`).set(as('buyer')).send({ rating: 4, tags: ['responsive', 'friendly'], comment: 'Quick replies' })
    assert.equal(posted.status, 201)
    const updated = await request.put(`${base}/review`).set(as('buyer')).send({ rating: 5, tags: ['responsive'], comment: 'Great seller' })
    assert.equal(updated.status, 200)
    assert.equal(updated.body.data.id, posted.body.data.id, 'writing again replaces the review')

    const reviews = await request.get(`/api/v1/sellers/${sellerId}/reviews`)
    assert.equal(reviews.body.data.total, 1)
    assert.equal(reviews.body.data.summary.average, 5)
    assert.equal(reviews.body.data.items[0].comment, 'Great seller')
    assert.equal(reviews.body.data.items[0].reviewer.email, undefined)
    assert.deepEqual((await request.get(`/api/v1/listings/${listingId}`)).body.data.seller.trust.rating, { average: 5, count: 1 })

    assert.equal((await request.delete(`/api/v1/admin/reviews/${posted.body.data.id}`).set(as('seller'))).status, 403)
    assert.equal((await request.delete(`/api/v1/admin/reviews/${posted.body.data.id}`).set(as('admin'))).status, 200)
    assert.equal((await request.get(`/api/v1/sellers/${sellerId}/reviews`)).body.data.total, 0)
    const buyerId = (await User.findOne({ email: 'buyer@test.local' }))._id.toString()
    assert.equal((await request.get(`/api/v1/sellers/${buyerId}/reviews`)).status, 404, 'reviews of buyers are not public')
    assert.equal((await request.put(`${base}/review`).set(as('buyer')).send({ rating: 1 })).status, 409, 'a removed review cannot be rewritten')
  })

  test('members follow sellers and hear about their new ads', async () => {
    const sellerId = (await User.findOne({ email: 'seller@test.local' }))._id.toString()
    assert.equal((await request.post(`/api/v1/sellers/${sellerId}/follow`)).status, 401)
    assert.equal((await request.post(`/api/v1/sellers/${sellerId}/follow`).set(as('seller'))).status, 409)
    const buyerId = (await User.findOne({ email: 'buyer@test.local' }))._id.toString()
    assert.equal((await request.post(`/api/v1/sellers/${buyerId}/follow`).set(as('other'))).status, 404, 'only sellers can be followed')

    const followed = await request.post(`/api/v1/sellers/${sellerId}/follow`).set(as('buyer'))
    assert.deepEqual(followed.body.data, { following: true, followers: 1 })
    assert.equal((await request.post(`/api/v1/sellers/${sellerId}/follow`).set(as('buyer'))).body.data.followers, 1, 'following twice changes nothing')

    const profile = await request.get(`/api/v1/sellers/${sellerId}`).set(as('buyer'))
    assert.equal(profile.body.data.followers, 1)
    assert.equal(profile.body.data.following, true)
    assert.deepEqual(profile.body.data.topCategories.map((c) => c.slug), ['vehicles'])
    assert.equal((await request.get(`/api/v1/sellers/${sellerId}`)).body.data.following, false)

    const mine = await request.get('/api/v1/users/me/following').set(as('buyer'))
    assert.equal(mine.body.data.items[0].id, sellerId)
    assert.equal(mine.body.data.items[0].activeListings, 1)

    const { alertFollowers } = await import('../src/modules/follows/follows.routes.js')
    await alertFollowers(await Listing.findById(listingId).lean())
    const Notification = (await import('../src/modules/notifications/notification.model.js')).default
    assert.ok(await Notification.exists({ user: buyerId, type: 'followed_seller_ad' }))

    const other = await request.post(`/api/v1/sellers/${sellerId}/follow`).set(as('other'))
    assert.equal(other.body.data.followers, 2)
    assert.deepEqual((await request.delete(`/api/v1/sellers/${sellerId}/follow`).set(as('other'))).body.data, { following: false, followers: 1 })
  })

  test('price insight, ads by id and ads per city', async (t) => {
    assert.equal((await request.get(`/api/v1/listings/${listingId}/price-insight`)).body.data, null, 'one ad is not enough to judge')
    const base = await Listing.findById(listingId).lean()
    const copies = await Listing.insertMany([60000, 65000, 70000, 75000, 80000].map((price, i) => ({
      seller: base.seller, categoryId: base.categoryId, categoryPath: base.categoryPath, listingType: 'sale', title: `Toyota Camry 2020 number ${i}`,
      description: base.description, price, city: 'Riyadh', district: 'Al Malqa', attributes: { ...base.attributes, year: 2020 }, status: 'published', publishedAt: new Date(),
    })))
    // Removed even if a check fails, so later tests see the usual ads
    t.after(() => Listing.deleteMany({ _id: { $in: copies.map((c) => c._id) } }))
    const insight = await request.get(`/api/v1/listings/${listingId}/price-insight`)
    assert.equal(insight.status, 200)
    assert.equal(insight.body.data.typicalPrice, 70000)
    assert.equal(insight.body.data.verdict, 'fair')
    assert.equal(insight.body.data.scope, 'city')
    assert.equal(insight.body.data.sampleSize, 5)
    assert.equal((await request.get('/api/v1/listings/000000000000000000000000/price-insight')).status, 404)

    const views = (await Listing.findById(listingId).lean()).views
    const byIds = await request.get(`/api/v1/listings/by-ids?ids=${copies[1].id},${listingId},000000000000000000000000,not-an-id`)
    assert.deepEqual(byIds.body.data.map((l) => l.id), [copies[1].id, listingId], 'kept in the order asked; unknown ids are skipped')
    assert.equal((await Listing.findById(listingId).lean()).views, views, 'comparing does not count as a view')

    const cities = await request.get('/api/v1/search/cities')
    assert.deepEqual(cities.body.data, [{ city: 'Riyadh', count: 6 }])
    assert.deepEqual((await request.get('/api/v1/search/cities?category=property')).body.data, [])
  })

  test('the price can be marked negotiable', async (t) => {
    const draft = await request.post('/api/v1/listings').set(as('seller')).send({
      categoryId: cars._id.toString(), listingType: 'sale', title: 'Honda Accord 2019 clean', description: 'Second owner, regular service, new tyres fitted last month.',
      price: 45000, negotiable: true, city: 'Jeddah', district: 'Al Rawdah', attributes: { make: 'Honda', model: 'Accord', year: 2019, mileage: 90000, transmission: 'Automatic', condition: 'Used' },
    })
    assert.equal(draft.status, 201)
    t.after(() => Listing.deleteOne({ _id: draft.body.data.id }))
    assert.equal(draft.body.data.negotiable, true)
    const edited = await request.patch(`/api/v1/listings/${draft.body.data.id}`).set(as('seller')).send({ price: 44000 })
    assert.equal(edited.body.data.negotiable, true, 'an edit keeps the setting unless it is changed')
  })

  test('sellers see how many of their ads are in each status', async () => {
    const summary = await request.get('/api/v1/listings/mine/summary').set(as('seller'))
    assert.equal(summary.status, 200)
    const seller = await User.findOne({ email: 'seller@test.local' })
    assert.equal(summary.body.data.byStatus.published, await Listing.countDocuments({ seller: seller._id, status: 'published' }))
    assert.equal(typeof summary.body.data.views, 'number')
    assert.equal((await request.get('/api/v1/listings/mine/summary')).status, 401)
  })

  test('admins see how many ads are in each status', async () => {
    const counts = await request.get('/api/v1/admin/moderation/counts').set(as('admin'))
    assert.equal(counts.status, 200)
    assert.equal(counts.body.data.published, await Listing.countDocuments({ status: 'published' }))
    assert.equal((await request.get('/api/v1/admin/moderation/counts').set(as('buyer'))).status, 403)
  })

  test('admins see report totals and can filter reports by reason', async () => {
    const filed = await request.post(`/api/v1/listings/${listingId}/reports`).set(as('buyer')).send({ reason: 'Scam or fraud', details: 'Asked for a deposit' })
    assert.equal(filed.status, 201)

    const summary = await request.get('/api/v1/admin/reports/summary').set(as('admin'))
    assert.equal(summary.status, 200)
    assert.equal(summary.body.data.byStatus.open, 1)
    assert.deepEqual(summary.body.data.byReason, [{ reason: 'Scam or fraud', count: 1 }])
    assert.equal(summary.body.data.daily.length, 30)
    assert.equal(summary.body.data.daily.at(-1).open, 1, 'today counts the new report')
    assert.equal((await request.get('/api/v1/admin/reports/summary').set(as('seller'))).status, 403)

    assert.equal((await request.get(`/api/v1/admin/reports?reason=${encodeURIComponent('Scam or fraud')}`).set(as('admin'))).body.data.total, 1)
    assert.equal((await request.get(`/api/v1/admin/reports?reason=${encodeURIComponent('Duplicate ad')}`).set(as('admin'))).body.data.total, 0)

    const resolved = await request.patch(`/api/v1/admin/reports/${filed.body.data.id}/status`).set(as('admin')).send({ status: 'resolved' })
    assert.equal(resolved.status, 200)
    const after = await request.get('/api/v1/admin/reports/summary').set(as('admin'))
    assert.equal(after.body.data.byStatus.resolved, 1)
    assert.deepEqual(after.body.data.byReason, [])
    assert.equal(after.body.data.daily.at(-1).closed, 1)
  })

  test('ads expire and can be renewed', async () => {
    const early = await request.post(`/api/v1/listings/${listingId}/renew`).set(as('seller'))
    assert.equal(early.status, 409)

    await Listing.updateOne({ _id: listingId }, { $set: { expiresAt: new Date(Date.now() - 1000) } })
    await runExpiryJob()
    assert.equal((await Listing.findById(listingId).lean()).status, 'expired')
    assert.equal((await request.get('/api/v1/search/listings?category=cars')).body.data.total, 0)

    const renewed = await request.post(`/api/v1/listings/${listingId}/renew`).set(as('seller'))
    assert.equal(renewed.status, 200)
    assert.equal(renewed.body.data.status, 'published')
    assert.ok(new Date(renewed.body.data.expiresAt) > new Date())
  })

  test('saved-search alerts reach matching searches', async () => {
    const saved = await request.post('/api/v1/users/me/saved-searches').set(as('other')).send({ label: 'Toyotas in Riyadh', criteria: { category: 'cars', city: 'Riyadh', f_make: 'Toyota' } })
    assert.equal(saved.status, 201)

    const { alertSavedSearches } = await import('../src/modules/alerts/alerts.service.js')
    await alertSavedSearches((await Listing.findById(listingId).lean()))
    const notifications = await request.get('/api/v1/notifications').set(as('other'))
    assert.ok(JSON.stringify(notifications.body.data).includes('saved_search_match'))
  })

  test('settings: public read, admin-only write, safe links only', async () => {
    const pub = await request.get('/api/v1/settings')
    assert.equal(pub.status, 200)
    assert.ok(pub.body.data.listings.maxPhotos)
    assert.equal((await request.patch('/api/v1/admin/settings').set(as('buyer')).send({ listings: { maxPhotos: 5 } })).status, 403)
    const bad = await request.patch('/api/v1/admin/settings').set(as('admin')).send({ announcement: { enabled: true, text: 'Hello', link: 'javascript:alert(1)' } })
    assert.equal(bad.status, 400)
    assert.equal((await request.get('/api/v1/pages/terms')).status, 200)
    assert.equal((await request.get('/api/v1/pages/unknown')).status, 404)
  })

  /* ---------- Security ---------- */

  test('admins can feature a live ad; members cannot', async () => {
    assert.equal((await request.post(`/api/v1/admin/listings/${listingId}/feature`).set(as('buyer')).send({ days: 7 })).status, 403)
    assert.equal((await request.post(`/api/v1/admin/listings/${listingId}/feature`).set(as('admin')).send({ days: 5 })).status, 400)
    const featured = await request.post(`/api/v1/admin/listings/${listingId}/feature`).set(as('admin')).send({ days: 7 })
    assert.equal(featured.status, 200)
    assert.ok(featured.body.data.featuredUntil)
    assert.equal((await request.get('/api/v1/search/listings?featured=true')).body.data.total, 1)
    assert.equal((await request.delete(`/api/v1/admin/listings/${listingId}/feature`).set(as('admin'))).status, 200)
    assert.equal((await request.get('/api/v1/search/listings?featured=true')).body.data.total, 0)
  })

  test('a seller cannot change another seller\'s ad', async () => {
    await User.create({ name: 'Seller Two', email: 'seller2@test.local', password: PASSWORD, accountType: 'seller' })
    tokens.seller2 = (await login('seller2@test.local')).body.data.accessToken
    assert.equal((await request.patch('/api/v1/users/me').set(as('seller2')).send({ phone: '0500' })).status, 400)
    assert.equal((await request.patch(`/api/v1/listings/${listingId}`).set(as('seller2')).send({ price: 1 })).status, 404)
    assert.equal((await request.post(`/api/v1/listings/${listingId}/withdraw`).set(as('seller2'))).status, 404)
    assert.equal((await Listing.findById(listingId).lean()).price, 72000)
  })

  test('uploads that are not real images are refused', async () => {
    const fake = await request.post(`/api/v1/listings/${listingId}/photos`).set(as('seller'))
      .attach('photos', Buffer.from('<?php echo "not an image"; ?>'), { filename: 'photo.jpg', contentType: 'image/jpeg' })
    assert.equal(fake.status, 400)

    const sharp = (await import('sharp')).default
    const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#6c47ff' } }).png().toBuffer()
    const real = await request.post(`/api/v1/listings/${listingId}/photos`).set(as('seller'))
      .attach('photos', png, { filename: 'photo.png', contentType: 'image/png' })
    assert.equal(real.status, 201)
    // A new photo sends the ad back for review, so its photos are private until it is approved again
    const url = real.body.data.photos.at(-1).url
    assert.match(url, /^\/api\/v1\/files\/private\/listings\/[0-9a-f-]{36}\.webp\?exp=\d+&sig=/)
    assert.equal((await request.get(url)).status, 200, 'the owner sees it through a signed link')
    const name = url.split('?')[0].split('/').pop()
    assert.equal((await request.get(`/api/v1/files/listings/${name}`)).status, 404, 'no plain link while the ad is not live')
    assert.equal((await request.get('/api/v1/files/listings/..%2F..%2F.env')).status, 404)

    // Photos saved before photos became private are moved into the private folder by a background job
    const { mkdir, writeFile, access } = await import('node:fs/promises')
    const path = (await import('node:path')).default
    const oldName = '00000000-0000-4000-8000-000000000001.webp'
    await mkdir(path.join(process.env.UPLOAD_DIR, 'public/listings'), { recursive: true })
    await writeFile(path.join(process.env.UPLOAD_DIR, 'public/listings', oldName), png)
    await Listing.updateOne({ _id: listingId }, { $push: { photos: { key: `public/listings/${oldName}`, width: 40, height: 30 } } })
    const { makeOldListingPhotosPrivate } = await import('../src/modules/listings/listing.photos.js')
    assert.equal(await makeOldListingPhotosPrivate(), 1)
    assert.equal(await makeOldListingPhotosPrivate(), 0, 'running it again changes nothing')
    const keys = (await Listing.findById(listingId).lean()).photos.map((p) => p.key)
    assert.ok(keys.includes(`private/listings/${oldName}`))
    await access(path.join(process.env.UPLOAD_DIR, 'private/listings', oldName))
    await Listing.updateOne({ _id: listingId }, { $pull: { photos: { key: `private/listings/${oldName}` } } })
  })

  test('a suspended account is signed out at once', async () => {
    const users = await request.get('/api/v1/admin/users?q=other@test.local').set(as('admin'))
    const other = users.body.data.items[0]
    const suspended = await request.patch(`/api/v1/admin/users/${other.id}/status`).set(as('admin')).send({ status: 'suspended', reason: 'Spam messages' })
    assert.equal(suspended.status, 200)
    assert.equal((await request.get('/api/v1/users/me').set(as('other'))).status, 401)
    assert.equal((await login('other@test.local')).status, 403)
  })

  test('a deletion request can be cancelled, and an admin deletion erases the account', async () => {
    const requested = await request.post('/api/v1/users/me/deletion-request').set(as('buyer')).send({ reason: 'Moving abroad' })
    assert.equal(requested.status, 200)
    assert.equal((await request.delete('/api/v1/users/me/deletion-request').set(as('buyer'))).status, 200)
    assert.equal((await User.findOne({ email: 'buyer@test.local' }).lean()).deletionRequestedAt, null)

    await request.post('/api/v1/users/me/deletion-request').set(as('buyer')).send({ reason: 'Moving abroad' })
    const queue = await request.get('/api/v1/admin/users?deletion=requested').set(as('admin'))
    const buyer = queue.body.data.items.find((u) => u.email === 'buyer@test.local')
    assert.equal(buyer.deletionReason, 'Moving abroad')

    assert.equal((await request.post(`/api/v1/admin/users/${buyer.id}/delete`).set(as('admin')).send({ reason: 'x' })).status, 400)
    const deleted = await request.post(`/api/v1/admin/users/${buyer.id}/delete`).set(as('admin')).send({ reason: 'User asked for deletion' })
    assert.equal(deleted.status, 200)
    assert.equal(deleted.body.data.status, 'deleted')
    assert.equal(deleted.body.data.name, 'Deleted user')
    assert.notEqual(deleted.body.data.email, 'buyer@test.local')

    assert.equal((await request.get('/api/v1/users/me').set(as('buyer'))).status, 401)
    assert.equal((await login('buyer@test.local')).status, 401)
    const thread = await request.get(`/api/v1/conversations/${conversationId}/messages`).set(as('seller'))
    assert.ok(thread.body.data.items.every((m) => m.sender !== buyer.id || m.body === ''))
    assert.equal((await request.post(`/api/v1/admin/users/${buyer.id}/delete`).set(as('admin')).send({ reason: 'Again please' })).status, 409)
  })

  test('a paid Stripe checkout waits for an admin, then features the ad once', async () => {
    const Payment = (await import('../src/modules/payments/payment.model.js')).default
    const { stripe } = await import('../src/services/stripe.service.js')
    const seller = await User.findOne({ email: 'seller@test.local' })
    const payment = await Payment.create({ user: seller._id, listing: listingId, days: 7, amount: 4900, stripeSessionId: 'cs_test_paid' })

    const event = (type, object) => JSON.stringify({ id: `evt_${type}`, object: 'event', type, data: { object } })
    const send = (payload, secret = process.env.STRIPE_WEBHOOK_SECRET) => request.post('/api/v1/payments/stripe/webhook')
      .set('content-type', 'application/json')
      .set('stripe-signature', stripe().webhooks.generateTestHeaderString({ payload, secret }))
      .send(payload)

    const paid = event('checkout.session.completed', { id: 'cs_test_paid', object: 'checkout.session', payment_status: 'paid', amount_total: 4900, currency: 'sar', payment_intent: 'pi_test' })
    assert.equal((await send(paid, 'whsec_wrong')).status, 400, 'unsigned events are refused')
    assert.equal((await send(paid)).status, 200)
    assert.equal((await send(paid)).status, 200, 'a repeated event is accepted and ignored')

    const recorded = await Payment.findById(payment._id).lean()
    assert.equal(recorded.status, 'paid')
    assert.match(recorded.invoiceNumber, /^FS-\d{4}-000001$/)
    assert.equal((await Listing.findById(listingId).lean()).featuredUntil, null, 'nothing is featured before an admin approves')

    const queue = await request.get('/api/v1/admin/payments?status=paid').set(as('admin'))
    assert.equal(queue.body.data.items.length, 1)
    assert.equal(queue.body.data.items[0].amount, 49)

    assert.equal((await request.post(`/api/v1/admin/payments/${payment.id}/approve`).set(as('seller'))).status, 403)
    // The photo upload above sent the ad back for review, so it is not live yet
    assert.equal((await request.post(`/api/v1/admin/payments/${payment.id}/approve`).set(as('admin'))).status, 409, 'an ad that is not live is not featured')
    assert.equal((await Payment.findById(payment._id).lean()).status, 'paid', 'the payment stays in the queue to approve or refund')
    assert.equal((await request.post(`/api/v1/admin/listings/${listingId}/approve`).set(as('admin'))).status, 200)
    const livePhoto = (await request.get(`/api/v1/listings/${listingId}`)).body.data.photos.at(-1).url
    assert.match(livePhoto, /^\/api\/v1\/files\/listings\/[0-9a-f-]{36}\.webp$/, 'a live ad has plain photo links')
    assert.equal((await request.get(livePhoto)).status, 200)
    const approved = await request.post(`/api/v1/admin/payments/${payment.id}/approve`).set(as('admin'))
    assert.equal(approved.status, 200)
    assert.equal(approved.body.data.status, 'approved')
    const featuredUntil = (await Listing.findById(listingId).lean()).featuredUntil
    assert.ok(featuredUntil > new Date(Date.now() + 6.9 * 864e5))
    assert.equal((await request.post(`/api/v1/admin/payments/${payment.id}/approve`).set(as('admin'))).status, 409, 'a payment is approved once')
    assert.equal((await request.post(`/api/v1/admin/payments/${payment.id}/reject`).set(as('admin')).send({ reason: 'Too late now' })).status, 409)

    const mine = await request.get('/api/v1/payments/mine').set(as('seller'))
    assert.equal(mine.status, 200)
    assert.equal(mine.body.data.items[0].id, payment.id)
    assert.equal(mine.body.data.totals.spent, 49)
    assert.equal((await request.get('/api/v1/payments/mine').set(as('seller2'))).body.data.total, 0, 'sellers see only their own payments')
    const invoice = await request.get(`/api/v1/payments/${payment.id}/invoice`).set(as('seller'))
    assert.equal(invoice.status, 200)
    assert.match(invoice.body.data.html, /FS-\d{4}-000001/)
    assert.equal((await request.get(`/api/v1/payments/${payment.id}/invoice`).set(as('seller2'))).status, 404)

    const other = await request.post('/api/v1/payments/promotions').set(as('seller2')).send({ listingId, days: 7 })
    assert.equal(other.status, 409, 'sellers can only promote their own ads')
    assert.equal((await request.post('/api/v1/payments/promotions').set(as('seller')).send({ listingId, days: 5 })).status, 400)
  })

  test('a business store goes public only after an admin checks its registration', async () => {
    assert.equal((await request.post('/api/v1/stores/mine').set(as('seller')).send({ name: 'Riyadh Motors', commercialRegistration: '12345' })).status, 400)
    const created = await request.post('/api/v1/stores/mine').set(as('seller')).send({ name: 'Riyadh Motors', city: 'Riyadh', commercialRegistration: '1010123456' })
    assert.equal(created.status, 201)
    assert.equal(created.body.data.status, 'pending')
    assert.equal((await request.post('/api/v1/stores/mine').set(as('seller')).send({ name: 'Second', commercialRegistration: '1010123457' })).status, 409, 'one store per seller')

    const slug = created.body.data.slug
    assert.equal((await request.get(`/api/v1/stores/${slug}`)).status, 404, 'pending stores are private')
    assert.equal((await request.post(`/api/v1/admin/stores/${created.body.data.id}/verify`).set(as('seller'))).status, 403)
    assert.equal((await request.get('/api/v1/admin/stores/counts').set(as('admin'))).body.data.pending, 1)
    assert.equal((await request.post(`/api/v1/admin/stores/${created.body.data.id}/verify`).set(as('admin'))).status, 200)
    const counts = await request.get('/api/v1/admin/stores/counts').set(as('admin'))
    assert.deepEqual(counts.body.data, { pending: 0, verified: 1, rejected: 0, suspended: 0 })

    const page = await request.get(`/api/v1/stores/${slug}`)
    assert.equal(page.status, 200)
    assert.equal(page.body.data.commercialRegistration, undefined, 'the CR number stays private')
    const seller = await User.findOne({ email: 'seller@test.local' })
    const profile = await request.get(`/api/v1/sellers/${seller.id}`)
    assert.equal(profile.body.data.trust.business.slug, slug)

    const renamed = await request.patch('/api/v1/stores/mine').set(as('seller')).send({ name: 'Riyadh Motors Co' })
    assert.equal(renamed.body.data.status, 'pending', 'a new name is checked again')
  })
})
