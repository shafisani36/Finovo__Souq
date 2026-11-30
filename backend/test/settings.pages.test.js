import { test } from 'node:test'
import assert from 'node:assert/strict'

import { updatePageText } from '../src/modules/settings/settings.service.js'
import { DEFAULT_SETTINGS } from '../src/modules/settings/settings.defaults.js'
import { ARABIC_PAGES } from '../src/modules/settings/settings.pages.ar.js'

const OLD_PRIVACY = 'Chats are visible only to the two people in them; our team may review a conversation when it is reported.'

test('old legal text gets the new chat review sentences in both languages', () => {
  const oldBody = DEFAULT_SETTINGS.pages.privacy.body
    .replace('Chats are visible to the two people in them and to our safety team, who review conversations to stop scams and to handle reports.', OLD_PRIVACY)
    .replace(' Messages you delete disappear from the chat but are kept for our safety team for 90 days.', '')
  const oldArabic = ARABIC_PAGES.privacy.body
    .replace('المحادثات يراها طرفاها وفريق السلامة لدينا، الذي يراجع المحادثات لمنع الاحتيال ومعالجة البلاغات.', 'المحادثات لا يراها إلا طرفاها، وقد يراجع فريقنا المحادثة عند الإبلاغ عنها.')
    .replace(' الرسائل التي تحذفها تختفي من المحادثة لكن يحتفظ بها فريق السلامة لمدة 90 يومًا.', '')
  assert.notEqual(oldBody, DEFAULT_SETTINGS.pages.privacy.body)

  const next = updatePageText({ body: oldBody, bodyAr: oldArabic }, 'privacy')
  assert.equal(next.body, DEFAULT_SETTINGS.pages.privacy.body)
  assert.equal(next.bodyAr, ARABIC_PAGES.privacy.body)
  assert.deepEqual(updatePageText(next, 'privacy'), next, 'running it again changes nothing')
})

test('terms get the new line once, and text an admin rewrote is left alone', () => {
  const line = '\n- Our safety team can read chats, including photos and voice messages, to stop scams and enforce these terms.'
  const oldTerms = DEFAULT_SETTINGS.pages.terms.body.replace(line, '')
  const next = updatePageText({ body: oldTerms, bodyAr: undefined }, 'terms')
  assert.equal(next.body, DEFAULT_SETTINGS.pages.terms.body)
  assert.equal(updatePageText(next, 'terms').body, next.body)
  assert.equal(updatePageText({ body: 'Our own terms.', bodyAr: 'شروطنا' }, 'terms').body, 'Our own terms.')
})
