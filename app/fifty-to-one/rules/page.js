// FTO-2.7 — /fifty-to-one/rules: the full rules, part 1 of the mock Ikenna approved on 10 December 2026,
// with the text of part 6 exactly (app/lib/fiftyToOneRules.js). The contents sit beside the text on a
// computer and above it on a phone, from the same markup (a wrapping flex row, as drawn). Every
// clause keeps its number and its own anchor (#c-4-1), so the emails can link straight to it.
// "Last updated" is RULES_VERSION's date.

import DocShell, { Marked, docMetadata } from '../DocShell';
import {
  RULES_TITLE, RULES_SUBTITLE, RULES_UPDATED, RULES_CHANGED, RULES_CHANGED_CLAUSES, RULES_SECTIONS, RULES_PATH, PRIVACY_PATH, MARKS, clauseId,
} from '../../lib/fiftyToOneRules.js';

export const metadata = docMetadata({
  title: RULES_TITLE,
  description: 'The full rules of Fifty to One, the debut novel competition from Calvary Scribblings and Linea House Publishing.',
  path: RULES_PATH,
});

const CSS = `
.ftr-grid{max-width:1052px;margin:0 auto;display:flex;flex-wrap:wrap;gap:32px 72px;align-items:flex-start}
.ftr-nav{flex:1 1 220px;min-width:0}
.ftr-nav-title{margin:0;font-family:'Cinzel',Georgia,serif;font-size:13px;font-weight:700;letter-spacing:2px;line-height:1.3;color:#2A0B4F}
.ftr-toc{margin:10px 0 0;padding:0;list-style:none;columns:2 150px;column-gap:20px}
.ftr-toc li{break-inside:avoid;padding:3px 0}
.ftr-toc a{display:inline-flex;gap:8px;text-decoration:none;font-size:17.5px;font-weight:600;line-height:1.35;color:#4A1A85}
.ftr-toc-n{min-width:22px;font-weight:700;color:#5B23A0}
.ftr-text{flex:999 1 560px;max-width:760px;min-width:0}
.ftr-sec+.ftr-sec{margin:44px 0 0;padding-top:36px;border-top:1px solid #DCCFEA}
.ftr-clauses{margin-top:14px;display:flex;flex-direction:column;gap:12px}
.ftr-clause{display:grid;grid-template-columns:52px minmax(0,1fr);column-gap:12px;align-items:baseline}
.ftr-n{font-size:clamp(18px,1.32vw,19px);font-weight:700;line-height:1.55;color:#5B23A0;font-variant-numeric:lining-nums}
.ftr-clause .ftd-list li{font-size:clamp(18px,1.32vw,19px);font-weight:500;line-height:1.55;color:#2D2140}
`;

// FTO-5: what the last change was, each clause number a link to it
const CHANGED = <Marked text={RULES_CHANGED} links={RULES_CHANGED_CLAUSES.map((n) => [n, `#${clauseId(n)}`])} />;

function Item({ text, itemLead }) {
  const i = itemLead ? text.indexOf(itemLead) : -1;
  return i > 0 ? <li><strong className="ftd-strong">{text.slice(0, i)}</strong>{text.slice(i)}</li> : <li>{text}</li>;
}

export default function FiftyToOneRules() {
  return (
    <DocShell section="rules" width={1052} title={RULES_TITLE} subtitle={RULES_SUBTITLE} updated={RULES_UPDATED} changed={CHANGED} css={CSS}>
      <div className="ftr-grid">
        <nav aria-label="Contents" className="ftr-nav">
          <p className="ftr-nav-title">CONTENTS</p>
          <ol className="ftr-toc">
            {RULES_SECTIONS.map((s) => (
              <li key={s.n}><a href={`#s-${s.n}`}><span className="ftr-toc-n">{s.n}</span><span>{s.title}</span></a></li>
            ))}
          </ol>
        </nav>
        <div className="ftr-text">
          {RULES_SECTIONS.map((s) => (
            <section key={s.n} id={`s-${s.n}`} className="ftr-sec" data-rules-section={s.n}>
              <h2 className="ftd-h2"><span className="ftd-h2-n">{s.n}.</span> {s.title}</h2>
              <div className="ftr-clauses">
                {s.clauses.map((c) => {
                  const m = MARKS[c.n] || {};
                  const body = <Marked text={c.text} links={m.links} lead={m.lead} />;
                  return (
                    <div key={c.n} id={clauseId(c.n)} className="ftr-clause" data-clause={c.n}>
                      <span className="ftr-n">{c.n}</span>
                      {c.items ? (
                        <div>
                          <p className="ftd-body">{body}</p>
                          <ul className="ftd-list">{c.items.map((t) => <Item key={t} text={t} itemLead={m.itemLead} />)}</ul>
                        </div>
                      ) : <p className="ftd-body">{body}</p>}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
          <p className="ftd-end"><a href="/fifty-to-one">Back to Fifty to One</a><a href={PRIVACY_PATH}>Privacy note</a></p>
        </div>
      </div>
    </DocShell>
  );
}
