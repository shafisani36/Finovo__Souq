import Setting, { PAGE_SLUGS } from './setting.model.js'
import { DEFAULT_SETTINGS } from './settings.defaults.js'
import { ARABIC_PAGES } from './settings.pages.ar.js'
import { paymentsAvailable } from '../../services/stripe.service.js'

const CACHE_TTL_MS = 60_000
let cached = null

/**
 * Sentences of our own legal text that a later release changed. A page that still has the old
 * sentence gets the new one; a sentence an admin rewrote is left alone.
 */
const PAGE_TEXT_UPDATES = [
  {
    slug: 'terms',
    from: ['- Do not ask for payment outside a safe, in-person deal.', '- لا تطلب الدفع خارج صفقة آمنة تتم وجهًا لوجه.'],
    to: [
      '- Do not ask for payment outside a safe, in-person deal.\n- Our safety team can read chats, including photos and voice messages, to stop scams and enforce these terms.',
      '- لا تطلب الدفع خارج صفقة آمنة تتم وجهًا لوجه.\n- يمكن لفريق السلامة لدينا قراءة المحادثات، بما فيها الصور والرسائل الصوتية، لمنع الاحتيال وتطبيق هذه الشروط.',
    ],
    marker: ['Our safety team can read chats', 'يمكن لفريق السلامة لدينا قراءة المحادثات'],
  },
  {
    slug: 'privacy',
    from: ['Chats are visible only to the two people in them; our team may review a conversation when it is reported.', 'المحادثات لا يراها إلا طرفاها، وقد يراجع فريقنا المحادثة عند الإبلاغ عنها.'],
    to: [
      'Chats are visible to the two people in them and to our safety team, who review conversations to stop scams and to handle reports.',
      'المحادثات يراها طرفاها وفريق السلامة لدينا، الذي يراجع المحادثات لمنع الاحتيال ومعالجة البلاغات.',
    ],
  },
  {
    slug: 'privacy',
    from: ['voice notes you send to other users.\n', 'والرسائل الصوتية التي ترسلها إلى المستخدمين الآخرين.\n'],
    to: [
      'voice notes you send to other users. Messages you delete disappear from the chat but are kept for our safety team for 90 days.\n',
      'والرسائل الصوتية التي ترسلها إلى المستخدمين الآخرين. الرسائل التي تحذفها تختفي من المحادثة لكن يحتفظ بها فريق السلامة لمدة 90 يومًا.\n',
    ],
  },
]

/** Brings our own sentences up to date; returns the English and Arabic text after the update */
export const updatePageText = (page, slug) => {
  const next = { body: page.body, bodyAr: page.bodyAr }
  for (const update of PAGE_TEXT_UPDATES.filter((u) => u.slug === slug)) {
    for (const [i, field] of ['body', 'bodyAr'].entries()) {
      const text = next[field]
      if (typeof text !== 'string' || !text.includes(update.from[i]) || (update.marker && text.includes(update.marker[i]))) continue
      next[field] = text.replace(update.from[i], update.to[i])
    }
  }
  return next
}

// Settings added in a later release get their default value once, without touching what admins already changed
const addMissingDefaults = async (doc) => {
  const $set = {}
  for (const slug of PAGE_SLUGS) {
    const page = doc.pages?.[slug]
    if (!page) {
      $set[`pages.${slug}`] = { ...DEFAULT_SETTINGS.pages[slug], titleAr: ARABIC_PAGES[slug].title, bodyAr: ARABIC_PAGES[slug].body, updatedAt: new Date() }
      continue
    }
    const next = updatePageText(page, slug)
    // Pages saved before Arabic existed get the Arabic text only if the English text is still ours
    if (page.bodyAr === undefined && next.body === DEFAULT_SETTINGS.pages[slug].body) {
      next.bodyAr = ARABIC_PAGES[slug].body
      $set[`pages.${slug}.titleAr`] = ARABIC_PAGES[slug].title
    }
    const changed = ['body', 'bodyAr'].filter((field) => next[field] !== page[field])
    for (const field of changed) $set[`pages.${slug}.${field}`] = next[field]
    if (changed.includes('body') || (changed.includes('bodyAr') && page.bodyAr !== undefined)) $set[`pages.${slug}.updatedAt`] = new Date()
  }
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS.listings)) if (doc.listings?.[key] === undefined) $set[`listings.${key}`] = value
  if (!doc.promotions?.packages) $set.promotions = DEFAULT_SETTINGS.promotions
  if (!Object.keys($set).length) return doc
  return Setting.findOneAndUpdate({ key: 'site' }, { $set }, { returnDocument: 'after', lean: true })
}

/** The settings document, created with the defaults on first use and kept in memory for a minute */
export const getSettings = async () => {
  if (!cached || Date.now() - cached.loadedAt > CACHE_TTL_MS) {
    const load = () => Setting.findOneAndUpdate({ key: 'site' }, { $setOnInsert: DEFAULT_SETTINGS }, { upsert: true, returnDocument: 'after', lean: true })
    let doc
    try {
      doc = await load()
    } catch (error) {
      // Two first requests raced to create the document; the other one won, so read it
      if (error.code !== 11000) throw error
      doc = await load()
    }
    doc = await addMissingDefaults(doc)
    cached = { doc, loadedAt: Date.now() }
  }
  return cached.doc
}

export const invalidateSettings = () => {
  cached = null
}

/** What every visitor needs on every page; page bodies are fetched separately */
export const toPublicSettings = (s) => ({
  contact: s.contact,
  social: s.social,
  announcement: s.announcement.enabled && s.announcement.text ? { text: s.announcement.text, tone: s.announcement.tone, link: s.announcement.link || null } : null,
  listings: { maxPhotos: s.listings.maxPhotos, expiryDays: s.listings.expiryDays ?? 30 },
  // Sellers only see paid promotion when it is switched on and Stripe is configured
  promotions: {
    enabled: Boolean(s.promotions?.enabled && s.promotions.packages?.length && paymentsAvailable()),
    currency: 'SAR',
    packages: s.promotions?.packages ?? [],
  },
})
