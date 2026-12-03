// QUIZ-2.2 — out/editions.json: the quiz editions that are ON (dated AND approved), from the config,
// written at build the way out/build.json is. The shape and the rules are app/lib/editionsFeed.js;
// the contract is docs/QUIZZES.md §7a. A config the app could not take whole fails the build here.
//
// EDITIONS_OUT_DIR overrides the output folder (the tests write to a temporary one).
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { editionsFeed } from '../app/lib/editionsFeed.js';

const dir = process.env.EDITIONS_OUT_DIR || resolve(process.cwd(), 'out');
const feed = editionsFeed();
await writeFile(resolve(dir, 'editions.json'), JSON.stringify(feed) + '\n');
console.log(`[stamp-editions] ${dir === resolve(process.cwd(), 'out') ? 'out/editions.json' : 'editions.json'}: ${feed.editions.length} edition(s) listed${feed.editions.length ? ` (${feed.editions.map((e) => e.id).join(', ')})` : ''}`);
