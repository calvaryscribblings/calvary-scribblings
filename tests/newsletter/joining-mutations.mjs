// SIGN-1 — the mutants: each loosens one check, one number or one promise, and the suite must turn red.
//
//   node tests/newsletter/joining-mutations.mjs [--only=B1,C2]
import { runMutants } from '../quiz/mutations-lib.mjs';

const JOIN = [process.execPath, ['--test', 'tests/newsletter/joining.test.mjs']];
const BOX = [process.execPath, ['--test', 'tests/newsletter/join.test.mjs', 'tests/newsletter/account.test.mjs']];
const RULES = ['npx', ['firebase', 'emulators:exec', '--only', 'database,storage', '--project', 'demo-calvary-rules', 'node --test tests/rules/shop2-subscribers.test.mjs'], { emulator: true }];
const page = (config, grep) => ['npx', ['firebase', 'emulators:exec', '--only', config === 'form' ? 'auth,database,storage' : 'auth,database', '--project', config === 'form' ? 'demo-calvary-fto' : 'calvary-scribblings', `rm -rf .next && playwright test -c ${config === 'form' ? 'tests/fifty-to-one/playwright.form.config.mjs' : 'tests/mkt/playwright.config.mjs'} -g '${grep}'`], { emulator: true }];
const W = 'workers-external/calvary-newsletter.worker.js';
const w = (id, name, from, to) => ({ id, name, file: W, from, to, suite: JOIN });

const mutants = [
  w('B1', '2 KB and a byte', 'if (size > SIGNUP_BYTES)', 'if (size > SIGNUP_BYTES + 1)'),
  w('B2', 'a byte short of 2 KB', 'if (size > SIGNUP_BYTES)', 'if (size >= SIGNUP_BYTES)'),
  w('B4', 'broken UTF-8', '{ fatal: true }', '{ fatal: false }'),
  w('B5', 'an address that isn’t words', 'typeof body.email !== "string" || ', ''),
  w('B6', 'a line break or a control character in an address', ' || CONTROL_CHARS.test(body.email)) return null;', ') return null;'),
  w('B7', '5 characters', 'email.length < 6', 'email.length < 5'),
  w('B8', '255 characters', 'email.length > 254', 'email.length > 256'),
  w('B9', 'only an @', '!EMAIL_SHAPE.test(email)', '!email.includes("@")'),
  w('B10', 'a name round an address', ' || EMAIL_EXTRAS.test(email)', ''),
  w('B11', 'a name that isn’t words', 'typeof name !== "string" || name.length', 'name.length'),
  w('B12', 'a name of 121', 'name.length > 120', 'name.length > 121'),
  w('B13', 'a control character in a name', ' || CONTROL_CHARS.test(name))', ')'),
  w('B14', 'the address is kept as typed', 'return { email, name, place };', 'return { email: body.email, name, place };'),
  w('C1', 'four a day for one address', 'address: 3', 'address: 4'),
  w('C2', 'two', 'address: 3', 'address: 2'),
  w('C3', '21 an hour', 'networkHour: 20', 'networkHour: 21'),
  w('C4', '19 an hour', 'networkHour: 20', 'networkHour: 19'),
  w('C5', '61 a day', 'networkDay: 60', 'networkDay: 61'),
  w('C6', '59 a day', 'networkDay: 60', 'networkDay: 59'),
  w('C7', '401 for the site', 'site: 400', 'site: 401'),
  w('C8', '399 for the site', 'site: 400', 'site: 399'),
  w('C9', 'how it is typed makes it another address', 'mark(`a:${sameAddress(email)}`)', 'mark(`a:${email}`)'),
  w('C10', 'a network past its own limit uses up the site’s', 'if (address > SIGNUPS.address ||', 'await count("_all"); if (address > SIGNUPS.address ||'),
  w('C11', 'two at once are counted as one', 'return total;\n', 'await new Promise((r) => setImmediate(r)); const again = await (await fetch(`${days}/d${day}/${leaf}.json?${auth}`, { method: "PUT", body: JSON.stringify({ ".sv": { increment: 0 } }) })).json(); return again;\n'),
  w('D1', 'let through when the counts can’t be kept', 'if (counted !== "ok")', 'if (false)'),
  w('D2', 'a refused count is taken for one', 'const total = res.ok ? await res.json() : null;', 'const total = res.ok ? await res.json() : 1;'),
  w('D3', 'an answer that isn’t a number is let through', 'if (!Number.isInteger(total) || total < 1) throw new Error("not counted");', ''),
  w('D4', 'no network, no count', 'if (!network || !env.FIREBASE_SECRET) return "down";', 'if (!network) return "ok";'),
  w('E1', 'the answer says which limit', '{ error: "Too many sign-ups just now. Try again later." }', '{ error: "Too many sign-ups just now. Try again later.", email }'),
  w('E2', 'an error’s own words are sent', 'console.error(`[subscribe] not done (${err?.name || "Error"})`);\n        return Response.json({ error: "Could not record subscription." }', 'return Response.json({ error: err.message }'),
  w('E3', 'over the limit, the list is read all the same', 'if (counted === "over") return', 'if (counted === "over") await fetch(`${env.FIREBASE_DATABASE_URL}/subscribers.json?auth=${env.FIREBASE_SECRET}`); if (counted === "over") return'),
  w('F1', 'a plain hash', 'const mark = async (words) => [...new Uint8Array(await sign(key, words))', 'const mark = async (words) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(words)))'),
  w('F2', 'the address itself', 'count(`a-${who}`)', 'count(`a-${encodeURIComponent(sameAddress(email)).replaceAll(".", "_")}`)'),
  w('F3', 'IPv6 one address at a time', 'groups.slice(0, 4)', 'groups'),
  w('F4', 'the old days stay', 'if (old.length) await fetch', 'if (false) await fetch'),
  w('F5', 'today is cleared as well', 'Number(d.slice(1)) < day', 'Number(d.slice(1)) <= day'),
  { id: 'G1', name: 'a 429 is any other failure', file: 'app/lib/newsletter.js', from: "    if (res.status === 429) return 'later';\n", to: '', suite: BOX },
  { id: 'G2', name: 'the library card’s answer loses it', file: 'app/lib/newsletterAccount.js', from: "return r === 'later' ? 'later' : 'failed';", to: "return 'failed';", suite: BOX },
  { id: 'G3', name: 'the Fifty to One box says nothing', file: 'app/fifty-to-one/NewsletterAsk.js', from: "phase === 'invalid' || phase === 'later' ||", to: "phase === 'invalid' ||", suite: page('form', 'a failure keeps it') },
  { id: 'G4', name: 'the library card says nothing', file: 'app/components/NewsletterCard.js', from: "(phase === 'failed' || phase === 'later')", to: "phase === 'failed'", suite: page('mkt', 'the boxes on a 429') },
  { id: 'G5', name: 'the story-end box says the other line', file: 'app/components/NewsletterInvite.js', from: 'setError(NEWSLETTER_COPY.later);', to: 'setError(NEWSLETTER_COPY.failed);', suite: page('mkt', 'the boxes on a 429') },
  { id: 'R1', name: 'a client may add a row', file: 'database.rules.json', from: '".write": false,\n        ".validate": "newData.hasChildren([\'email\', \'subscribedAt\'])"', to: '".write": "!data.exists() && newData.exists()",\n        ".validate": "newData.hasChildren([\'email\', \'subscribedAt\'])"', suite: RULES },
];
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
runMutants('SIGN-1', mutants.filter((m) => !only || only.includes(m.id)));
