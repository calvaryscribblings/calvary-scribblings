// SHELF-1 — the mutants. Each breaks one thing the round promises, and the suite that claims to hold it must turn red.
//
//   node tests/shelves/shelves-mutations.mjs [--only=A1,B1]
import { runMutants } from '../quiz/mutations-lib.mjs';

const WORDS = [process.execPath, ['--test', 'tests/ci/shelf-1.test.mjs']];
const page = (grep) => ['npx', ['firebase', 'emulators:exec', '--only', 'auth,database', '--project', 'calvary-scribblings', `playwright test -x -c tests/shelves/playwright.config.mjs -g '${grep}'`], { emulator: true }];
const T = 'app/lib/taxonomy.js', H = 'app/lib/useShelfAddress.js', S = 'app/short/page.js', N = 'app/news/page.js';
const SHORT = page('/short: opens'), NEWS = page('/news: opens'), NONE = page('no shelf'), REFUSED = page('refuses');

const mutants = [
  { id: 'A1', name: '& is dropped', file: T, from: ".replace(/&/g, 'and')", to: '', suite: WORDS },
  { id: 'A2', name: 'capitals stay', file: T, from: 'label.toLowerCase()', to: 'label', suite: WORDS },
  { id: 'A3', name: 'a hyphen for every character', file: T, from: '/[^a-z0-9]+/g', to: '/[^a-z0-9]/g', suite: WORDS },
  { id: 'A4', name: 'two shelves with one address', file: T, from: "'Slice of Life', 'Mystery'", to: "'Slice of Life', 'Slice-of-Life', 'Mystery'", suite: WORDS },
  { id: 'A5', name: 'any category’s shelf will do', file: T, from: 'return subcategoriesFor(category).find((label)', to: 'return Object.values(SUBCATEGORIES).flat().find((label)', suite: WORDS },
  { id: 'A6', name: 'an address read without its capitals', file: T, from: 'shelfSlug(label) === slug)', to: 'shelfSlug(label) === String(slug).toLowerCase())', suite: WORDS },
  { id: 'B1', name: 'the address is not read', file: H, from: 'const here = () => window.location.search;', to: "const here = () => '';", suite: SHORT },
  { id: 'B2', name: 'All first, then the shelf', file: H, from: 'const active = empty ? ALL : asked;', to: "const [late, setLate] = useState(false); useEffect(() => { if (shelf.phase === 'ready') setTimeout(() => setLate(true), 300); }, [shelf.phase]); const active = empty || !late ? ALL : asked;", suite: SHORT },
  { id: 'B3', name: 'the parameter goes before the address is read', file: H, from: 'search !== null && active', to: 'active', suite: SHORT },
  { id: 'B4', name: 'a button leaves the address alone', file: H, from: 'write(value); setPressed', to: 'setPressed', suite: SHORT },
  { id: 'B5', name: 'Back steps through the buttons', file: H, from: 'window.history.replaceState(', to: 'window.history.pushState(', suite: SHORT },
  { id: 'B6', name: 'All stays in the address', file: H, from: 'url.searchParams.delete(PARAM);', to: "url.searchParams.set(PARAM, 'all');", suite: SHORT },
  { id: 'B7', name: '?via= is lost', file: H, from: "url.pathname + url.search + url.hash", to: "url.pathname + (value === ALL ? '' : `?shelf=${shelfSlug(value)}`) + url.hash", suite: NEWS },
  { id: 'B8', name: 'the shelf is sent with the arrival', file: 'app/lib/arrivalStore.js', from: 'JSON.stringify({ via: label })', to: 'JSON.stringify({ via: label, page: location.href })', suite: NEWS },
  { id: 'C1', name: 'an empty shelf opens empty', file: H, from: 'const active = empty ? ALL : asked;', to: 'const active = asked;', suite: NONE },
  { id: 'C2', name: 'an unknown shelf stays in the address', file: H, from: 'if (search !== null && active === ALL) write(ALL);', to: '', suite: NONE },
  { id: 'C3', name: 'the rest of the address after # is lost', file: H, from: 'url.search + url.hash', to: 'url.search', suite: NONE },
  { id: 'D1', name: 'a button needs the address to change', file: H, from: 'pressed?.search === search ? pressed.value :', to: '', suite: REFUSED },
  { id: 'E1', name: 'a button does not say it is pressed', file: S, from: 'aria-pressed={activeTab === tab.value}', to: '', suite: WORDS },
  { id: 'E2', name: '/news has no addresses', file: N, from: 'useShelfAddress(cat, shelf);', to: "useState('all');", suite: WORDS },
];
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
runMutants('SHELF-1', mutants.filter((m) => !only || only.includes(m.id)));
