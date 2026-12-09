// FTO-1 — the Fifty to One page's images, made once from the source files and committed.
//
//   node scripts/fifty-to-one/make-images.mjs <folder holding the unzipped assets>
//
// Reads the five judge portraits and the two logos by name (the zip's own file names), writes
// width-named WebP files to public/fifty-to-one-assets/, and writes the widths it made to
// app/lib/fiftyToOneImages.json, which is where the page builds its srcsets from.
//
// A DROP-IN. The portraits delivered for FTO-1 are 348 x 420, smaller than the 522 x 630
// originals. Every size is capped at the source's own width and NOTHING IS UPSCALED, so with
// today's files the judges stop at 348 (161, 196, 322, 348). When the 522-wide originals arrive,
// unzip them, run this again and commit: the manifest grows to 483 and 522 and the page follows
// with no code change. Stale files from an earlier run are removed, so the folder only ever holds
// what the manifest names.
//
// Reads local files and writes local files. No network, no database, no Storage.

import sharp from 'sharp';
import { mkdirSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT_DIR = join(ROOT, 'public', 'fifty-to-one-assets');
const MANIFEST = join(ROOT, 'app', 'lib', 'fiftyToOneImages.json');

// Judge cards are 196 px wide on desktop and 161 px on a 390 px phone; 1x, 2x and 3x of each.
// 3x desktop would be 588, past the 522 originals, so 522 caps it.
const JUDGE_WIDTHS = [161, 196, 322, 392, 483, 522];

// The mock's logo heights: in the hero (at their largest) and on the prize cards (52 px).
const LOGO_HEIGHTS = {
  'calvary-scribblings-logo': [52, 120],
  'linea-house-publishing-logo': [52, 92],
};
const DENSITIES = [1, 2, 3];

// The heights the confirmation email draws the logos at (the mock's part 4).
const EMAIL_LOGO_HEIGHTS = { 'calvary-scribblings-logo': 52, 'linea-house-publishing-logo': 40 };

export const JUDGES = ['ezioma-kalu', 'ever-obi', 'rosemary-okafor', 'ikenna-okeh', 'ikenna-okpara'];

async function main() {
  const src = process.argv[2];
  if (!src) throw new Error('usage: node scripts/fifty-to-one/make-images.mjs <assets folder>');
  const SRC = resolve(src);
  mkdirSync(OUT_DIR, { recursive: true });
  for (const f of readdirSync(OUT_DIR)) if (f.endsWith('.webp') || f.endsWith('-email.png')) rmSync(join(OUT_DIR, f));

  const manifest = { judges: {}, logos: {} };

  for (const name of JUDGES) {
    const file = join(SRC, `${name}.png`);
    if (!existsSync(file)) throw new Error(`missing ${name}.png`);
    const meta = await sharp(file).metadata();
    const widths = [...new Set(JUDGE_WIDTHS.map((w) => Math.min(w, meta.width)))].sort((a, b) => a - b);
    for (const w of widths) {
      await sharp(file).resize({ width: w }).webp({ quality: 82, alphaQuality: 90, effort: 6 })
        .toFile(join(OUT_DIR, `${name}-w${w}.webp`));
    }
    manifest.judges[name] = { width: meta.width, height: meta.height, widths };
  }

  for (const [name, heights] of Object.entries(LOGO_HEIGHTS)) {
    const file = join(SRC, `${name}.png`);
    if (!existsSync(file)) throw new Error(`missing ${name}.png`);
    const meta = await sharp(file).metadata();
    const want = heights.flatMap((h) => DENSITIES.map((d) => Math.min(h * d, meta.height)));
    const widths = [...new Set(want.map((h) => Math.round((h * meta.width) / meta.height)))].sort((a, b) => a - b);
    for (const w of widths) {
      await sharp(file).resize({ width: w }).webp({ quality: 90, alphaQuality: 95, effort: 6 })
        .toFile(join(OUT_DIR, `${name}-w${w}.webp`));
    }
    manifest.logos[name] = { width: meta.width, height: meta.height, widths };
  }

  // FTO-2.4a — the confirmation email's logos. Mail apps (Outlook above all) don't show WebP, so
  // each logo is also a PNG, at twice the height the email draws it (52 and 40 px), palette-packed.
  // Served from the live site at /fifty-to-one-assets/<name>-email.png.
  manifest.emailLogos = {};
  for (const [name, shown] of Object.entries(EMAIL_LOGO_HEIGHTS)) {
    const file = join(SRC, `${name}.png`);
    const meta = await sharp(file).metadata();
    const height = Math.min(shown * 2, meta.height);
    const width = Math.round((height * meta.width) / meta.height);
    await sharp(file).resize({ height }).png({ palette: true, quality: 90, compressionLevel: 9, effort: 10 })
      .toFile(join(OUT_DIR, `${name}-email.png`));
    manifest.emailLogos[name] = { file: `${name}-email.png`, width, height, shownHeight: shown, shownWidth: Math.round((shown * meta.width) / meta.height) };
  }

  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  const n = Object.values(manifest).flatMap((g) => Object.values(g)).reduce((s, x) => s + (x.widths ? x.widths.length : 1), 0);
  console.log(`[fifty-to-one images] wrote ${n} files and the manifest`);
}

main().catch((e) => { console.error('[fifty-to-one images]', e.message); process.exit(1); });
