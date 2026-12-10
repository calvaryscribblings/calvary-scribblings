// FTO-2.3 — the entry form's words (app/lib/fiftyToOneCopy.js), from the mock Ikenna approved on
// 8 December 2026. Every code the check, the fields or the server can give has a message; the
// house style holds (curly apostrophes, no straight ones); and the lines are the mock's.
//
//   node --test tests/ci/fifty-to-one-copy.test.mjs      (npm run test:ci)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENTRY_COPY as C, MANUSCRIPT_MESSAGES, SEND_MESSAGES, FIELD_MESSAGES, fieldMessage, londonReceived, fileSize, sendMessage } from '../../app/lib/fiftyToOneCopy.js';
import { MANUSCRIPT_REASONS, CONSENTS, validateEntryFields } from '../../app/lib/fiftyToOneEntry.js';

const strings = (o) => Object.values(o).flatMap((v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v : v && typeof v === 'object' ? strings(v) : []));

test('every reason the manuscript check gives has a message', () => {
  for (const [reason, group] of Object.entries(MANUSCRIPT_REASONS)) assert.ok(MANUSCRIPT_MESSAGES[group], `${reason} → ${group}`);
});

test('every refusal the entry Function sends has a message', () => {
  for (const code of ['closed', 'full', 'already_entered', 'email_unverified', 'busy', 'dropped', 'failed']) assert.ok(SEND_MESSAGES[code], code);
});

test('every field error has a message', () => {
  const bad = validateEntryFields({ consents: {} }, { rulesVersion: 'x' });
  for (const [field, code] of Object.entries(bad.errors)) assert.ok(fieldMessage(field, code), `${field}:${code}`);
  assert.equal(fieldMessage('wordCount', 'too_short'), 'Your novel must be between 40,000 and 100,000 words.');
  assert.equal(fieldMessage('wordCount', 'invalid'), 'Enter your word count as a number, such as 72,000.');
  assert.equal(fieldMessage('synopsis', 'too_long', { synopsisWords: 512 }), 'Your synopsis is 512 words. Bring it down to 500 or fewer.');
});

test('a tick box for every condition, in the order of the checks', () => {
  assert.deepEqual(Object.keys(C.consents), CONSENTS.map(([k]) => k));
});

test('house style: curly apostrophes, no straight ones, no emoji', () => {
  const all = [...strings(C), ...strings(MANUSCRIPT_MESSAGES), ...strings(SEND_MESSAGES), ...strings(FIELD_MESSAGES)];
  for (const s of all) {
    assert.ok(!s.includes("'"), s);
    assert.ok(!/\p{Extended_Pictographic}/u.test(s), s);
  }
});

test('the mock’s words, word for word', () => {
  assert.equal(C.formWhen, 'Entries close at 23:59 London time on Monday 11 January, or as soon as 50 entries are in.');
  assert.equal(C.send, 'Send my entry');
  assert.equal(C.sendHint, 'You can enter only once, so check everything before you send.');
  assert.equal(C.signedOutBody, 'Sign in with your Calvary account to enter. It’s one entry per account.');
  assert.equal(C.fullBody, 'Entries closed when the 50th arrived. If places free up, we may reopen entries here.');
  assert.equal(SEND_MESSAGES.closed, 'Entries closed before your entry arrived. We’re sorry — it hasn’t been entered, and your file won’t be kept.');
  assert.equal(MANUSCRIPT_MESSAGES.embedded_object, 'This Word file contains an embedded object we can’t accept. Save it as a PDF and send that instead.');
  assert.equal(C.synopsisCount(46), '46 of 500 words');
});

test('the time received, in London, and file sizes', () => {
  assert.equal(londonReceived(Date.UTC(2027, 0, 5, 9, 41)), 'Tuesday 5 January, 09:41 London time');
  assert.equal(londonReceived(Date.UTC(2027, 0, 5, 9, 41), { year: true }), 'Tuesday 5 January 2027, 09:41 London time');
  assert.equal(fileSize(1.4 * 1024 * 1024), '1.4 MB');
  assert.equal(fileSize(800 * 1024), '800 KB');
});

test('FTO-3.4: the three messages, word for word as ruled (10 Dec), and which answer gets which', () => {
  assert.equal(SEND_MESSAGES.dropped, 'The connection dropped before we could confirm your entry. It may still have arrived — if it did, an email with your entry number is on its way, so check your inbox before you send it again.');
  assert.equal(SEND_MESSAGES.busy, 'Your entry from a moment ago is still being saved. If no email with your entry number arrives within 15 minutes, send it again.');
  assert.equal(SEND_MESSAGES.already_entered, 'This account has already entered Fifty to One — your entry number is in the email we sent you. It’s one entry per account.');
  assert.equal(sendMessage(409, 'busy'), SEND_MESSAGES.busy, 'an entry from the same account still being saved');
  assert.equal(sendMessage(503, 'busy'), SEND_MESSAGES.failed, 'a failed reservation keeps "failed"');
  assert.equal(sendMessage(409, 'already_entered'), SEND_MESSAGES.already_entered);
  assert.equal(sendMessage(409, 'full'), SEND_MESSAGES.full);
  for (const [status, code] of [[502, 'failed'], [503, 'unavailable'], [400, 'bad_request'], [500, undefined], [502, 'dropped'], [400, 'toString']]) assert.equal(sendMessage(status, code), SEND_MESSAGES.failed, `${status} ${code}`);
});
