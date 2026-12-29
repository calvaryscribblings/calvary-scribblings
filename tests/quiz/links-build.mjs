// The links page as a build made at a given moment renders it (WIN-3; shared with WIN-4's browser spec).
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const PAGE = new URL('../../app/links/page.js', import.meta.url);
export const src = readFileSync(PAGE, 'utf8');
const tmp = mkdtempSync(join(tmpdir(), 'win3-links-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));

let n = 0;
/** The page's HTML from a build made at `now`. */
export async function builtAt(now) {
  const js = ts.transpileModule(src, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
    .replace(/from '(\.\.\/[^']+)'/g, (_, p) => `from '${new URL(`${p}.js`, PAGE).href}'`)
    .replace(/from "react\/jsx-runtime"/, `from '${pathToFileURL(join(process.cwd(), 'node_modules/react/jsx-runtime.js')).href}'`);
  const file = join(tmp, `page-${n++}.mjs`);
  writeFileSync(file, js);
  const real = Date.now;
  Date.now = () => now;
  try { return renderToStaticMarkup(createElement((await import(pathToFileURL(file).href)).default)); } finally { Date.now = real; }
}
