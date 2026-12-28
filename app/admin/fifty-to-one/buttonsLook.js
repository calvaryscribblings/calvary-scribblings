// FTO-4.2 — THE LOOK of the Fifty to One admin's one button (<Button>, buttons.js). Every
// state lives in this CSS (from .g-btn2, through app/lib/pressStates.js), never in a mouse handler and
// never inline; tests/ci/fifty-to-one-buttons.test.mjs fails on an inline-styled button in this folder.
//
//   fa-b      the dark page's button, 44px          fa-warn  the same, in the warning colour
//   fa-p      a cream panel's main button, 48px     fa-pg    its second-rank button, 48px
//   fa-row    fa-pg inside a table row, 44px        fa-tab   a panel's tab or toggle, 44px
//   fa-text   a text link that is a 44px target     fa-on    fa-b, filled, for an action that is standing
//   fa-done   fa-b saying what it did (“Saved”): disabled, but still easy to read
// A pressed toggle (aria-pressed, or aria-current on a tab) keeps its fill in every state.

import { pressStates, PRESS_KEYFRAMES } from '../../lib/pressStates.js';

const FF = "'Cormorant Garamond', Georgia, serif";
const PLUM = '#4A1A85';
const PAPER = '#F5F0E8';

export const FTO_ADMIN_CSS = `
${PRESS_KEYFRAMES}
.fa-b,.fa-p,.fa-pg,.fa-tab,.fa-text{box-sizing:border-box;display:inline-flex;flex-direction:column;align-items:center;justify-content:center;max-width:100%;font-family:${FF};line-height:1.2;cursor:pointer}
.fa-b[data-idle]::before,.fa-p[data-idle]::before,.fa-pg[data-idle]::before,.fa-tab[data-idle]::before,.fa-text[data-idle]::before{content:attr(data-idle);height:0;overflow:hidden;visibility:hidden}
.fa-b{min-height:44px;padding:0 14px;background:transparent;border:1px solid rgba(240,236,228,0.25);border-radius:8px;color:rgba(240,236,228,0.85);font-size:0.95rem}
${pressStates('.fa-b')}
${['[aria-pressed="true"]', '.fa-on'].map((on) => `.fa-b${on}{background-color:#6b2fad;border-color:#6b2fad;color:#fff}
${pressStates(`.fa-b${on}`, { bg: '#6b2fad', wash: PAPER })}`).join('\n')}
.fa-b.fa-done:disabled{opacity:0.7}
.fa-b.fa-warn{border-color:#f2a7a7;color:#f2a7a7}
${pressStates('.fa-b.fa-warn', { wash: '#f2a7a7' })}
.fa-p{min-height:48px;padding:0 22px;border:0;border-radius:999px;background:#5B23A0;color:#FFFFFF;font-size:18px;font-weight:700}
${pressStates('.fa-p', { bg: '#5B23A0', wash: PAPER, ring: PLUM })}
.fa-pg{min-height:48px;padding:0 22px;border:1.5px solid ${PLUM};border-radius:999px;background:#FFFFFF;color:#2A0B4F;font-size:18px;font-weight:700}
${pressStates('.fa-pg', { bg: '#FFFFFF', wash: PLUM, ring: PLUM })}
.fa-pg.fa-row{min-height:44px;padding:0 18px;font-size:16px}
.fa-tab{min-height:44px;padding:0 20px;border:1.5px solid #CDBBE3;border-radius:999px;background:transparent;color:#2A0B4F;font-size:18px;font-weight:700}
${pressStates('.fa-tab', { wash: PLUM, ring: PLUM })}
${['[aria-pressed="true"]', '[aria-current="page"]'].map((on) => `.fa-tab${on}{background-color:#2A0B4F;border-color:#2A0B4F;color:#FFFFFF}
${pressStates(`.fa-tab${on}`, { bg: '#2A0B4F', wash: PAPER, ring: PLUM })}`).join('\n')}
.fa-text{min-height:44px;min-width:44px;padding:0 8px;margin:0 -8px;border:0;border-radius:8px;background:transparent;color:${PLUM};font-size:17px;font-weight:600;text-decoration:underline;text-underline-offset:3px}
${pressStates('.fa-text', { wash: PLUM, ring: PLUM })}

.fa-err{margin:8px 0 0;color:#f2a7a7;font-size:1rem}
.fa-err-panel{margin:8px 0 0;color:#9B1C1C;font-size:16px;font-weight:600}

/* the eligibility row: the selects and Save on one line, the note under them on a phone */
.fa-elig{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;align-items:center}
.fa-field{box-sizing:border-box;height:44px;background:#0c0c10;color:#f0ece4;border:1px solid rgba(240,236,228,0.25);border-radius:8px;padding:0 10px;font-family:${FF};font-size:1rem}
.fa-elig .fa-reason{flex:1 1 80px;min-width:0;text-overflow:ellipsis}
.fa-elig .fa-note{flex:1 1 140px;min-width:0}
.fa-elig .fa-b{min-width:84px}
@media (max-width:640px){.fa-elig .fa-note{order:1;flex-basis:100%}}

/* FTO-5: the judges' tables. At 743px and under each row is a small card (Ikenna's layout, 28 Dec 2026) */
.fa-table{margin-top:16px;width:100%;border-collapse:separate;border-spacing:0;background:#FFFFFF;border:1px solid #E4D8EF;border-radius:14px;overflow:hidden}
.fa-table thead th{padding:12px 16px;text-align:left;border-bottom:1px solid #E4D8EF;background:#F7F3FB;font-family:Cinzel,Georgia,serif;font-size:12px;font-weight:700;letter-spacing:1.5px;color:#4A1A85}
.fa-table tbody th,.fa-table td{padding:12px 16px;text-align:left;border-bottom:1px solid #E4D8EF;font-size:19.5px;font-weight:600;vertical-align:middle}
.fa-one{white-space:nowrap}
.fa-t-progress .fa-row{min-width:112px;padding-block:4px}
.fa-t-rows td:nth-child(2){white-space:nowrap}
@media (min-width:744px){
.fa-table td:empty{padding:0}
.fa-t-progress thead th,.fa-t-progress tbody th,.fa-t-progress tbody td{padding-left:10px;padding-right:10px}
.fa-t-progress thead th:first-child,.fa-t-progress tbody th{padding-left:16px}
.fa-t-progress thead th:last-child,.fa-t-progress tbody td:last-child{padding-right:16px}
}
@media (max-width:743px){
.fa-table,.fa-table tbody{display:block}
.fa-table thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.fa-table tbody tr{display:grid;column-gap:12px;row-gap:2px;align-items:baseline;padding:14px 16px;border-bottom:1px solid #E4D8EF}
.fa-table tbody tr:last-child{border-bottom:0}
.fa-table tbody th,.fa-table tbody td{display:block;min-width:0;width:auto!important;padding:0;border:0;overflow-wrap:anywhere}
.fa-table tbody td:empty{display:none}
.fa-t-panel tbody tr{grid-template-columns:minmax(0,1fr) auto}
.fa-t-panel tbody th{grid-area:1/1}
.fa-t-panel tbody td:nth-child(2){grid-area:2/1}
.fa-t-panel tbody td:nth-child(3){grid-area:3/1/auto/-1}
.fa-t-panel tbody td:nth-child(4){grid-area:1/2/span 2/auto;align-self:center}
.fa-t-panel tbody td[data-welcome="none"]{padding-top:8px}
.fa-t-progress tbody tr{grid-template-columns:minmax(0,1fr) minmax(0,1fr);row-gap:10px}
.fa-t-progress tbody th,.fa-t-progress tbody td:not([data-label]){grid-column:1/-1}
.fa-t-progress tbody td[data-label]::before{content:attr(data-label);display:block;margin-bottom:2px;font:700 12px/1.3 Cinzel,Georgia,serif;letter-spacing:1.5px;text-transform:uppercase;color:#4A1A85}
.fa-t-rows tbody tr{grid-template-columns:34px minmax(0,1fr) auto}
.fa-t-rows tbody td:nth-child(1){grid-area:1/1}
.fa-t-rows tbody th{grid-area:1/2}
.fa-t-rows tbody td:nth-child(5){grid-area:1/3;text-align:right}
.fa-t-rows tbody td:nth-child(2){grid-area:2/2}
.fa-t-rows tbody td:nth-child(4){grid-area:2/2/auto/-1;justify-self:end}
.fa-t-rows tbody td:nth-child(6){grid-area:3/2/auto/-1}
.fa-t-own tbody tr{grid-template-columns:minmax(0,1fr)}
}
`;
