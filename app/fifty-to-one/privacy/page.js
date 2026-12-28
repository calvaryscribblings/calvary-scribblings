// FTO-2.7 — /fifty-to-one/privacy: the Fifty to One privacy note, part 2 of the mock Ikenna approved on
// 10 December 2026, word for word (app/lib/fiftyToOnePrivacy.js). "Last updated" is PRIVACY_VERSION's
// date.

import DocShell, { Marked, docMetadata } from '../DocShell';
import { PRIVACY_PATH, RULES_PATH } from '../../lib/fiftyToOneRules.js';
import { PRIVACY_TITLE, PRIVACY_SUBTITLE, PRIVACY_UPDATED, PRIVACY_INTRO, PRIVACY_SECTIONS } from '../../lib/fiftyToOnePrivacy.js';

export const metadata = docMetadata({
  title: PRIVACY_TITLE,
  description: 'What Fifty to One keeps when you enter, who sees it and when it is deleted.',
  path: PRIVACY_PATH,
});

const CSS = `
.ftp-wrap{max-width:760px;margin:0 auto}
.ftp-intro{margin:0 0 40px}
.ftp-intro p{margin:0;font-size:clamp(19px,1.5vw,21px);font-weight:600;line-height:1.5;color:#2D2140}
.ftp-sec+.ftp-sec{margin:40px 0 0;padding-top:32px;border-top:1px solid #DCCFEA}
.ftp-sec .ftd-body{margin-top:12px}
.ftp-sec .ftd-list{margin-top:12px}
.ftp-sec .ftd-list li+li{margin-top:8px}
.ftp-sec .ftd-body+.ftd-list{margin-top:8px}
.ftp-sec .ftd-list li{font-size:clamp(18px,1.32vw,19px);font-weight:500;line-height:1.55;color:#2D2140}
`;

export default function FiftyToOnePrivacy() {
  return (
    <DocShell section="privacy" width={760} title={PRIVACY_TITLE} subtitle={PRIVACY_SUBTITLE} updated={PRIVACY_UPDATED} css={CSS}>
      <div className="ftp-wrap">
        <section className="ftp-intro">
          <p><Marked text={PRIVACY_INTRO.text} links={PRIVACY_INTRO.links} /></p>
        </section>
        {PRIVACY_SECTIONS.map((s) => (
          <section key={s.title} className="ftp-sec" data-privacy-section={s.title}>
            <h2 className="ftd-h2">{s.title}</h2>
            {s.text && <p className="ftd-body"><Marked text={s.text} links={s.links} /></p>}
            {s.items && <ul className="ftd-list">{s.items.map((t) => <li key={t}>{t}</li>)}</ul>}
          </section>
        ))}
        <p className="ftd-end"><a href="/fifty-to-one">Back to Fifty to One</a><a href={RULES_PATH}>Read the full rules</a></p>
      </div>
    </DocShell>
  );
}
