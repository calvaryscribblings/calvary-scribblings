// The island's page, as HTML. Every place is a real link and every word is here, so the front door can
// be searched, read aloud and used before (or without) any script. public/island/app/island.js then
// takes this page as it stands: it finds the signs by data-place and its data in #isle-data.
import { ISLAND_CSS } from './css.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, ' ');
const count = (n) => Number(n || 0).toLocaleString('en-GB');

/** The places whose signs look different from the rest. */
const KIND = { home: 'home', books: 'shop', square: 'square', print: 'print' };

// Runs as the page is read, before anything is painted:
//   1. with scripts, the island; without them, the plain list. If the island's own file never comes, the list is back after fifteen seconds;
//   2. a reader who chose "Always open at Home" is taken there, unless they came from a page of ours (the menu's The Island link), went back, or asked with ?island=1;
//   3. the opening line starts typing at once, while the pictures are on their way. island.js waits for it (root.typing).
const FIRST = `(function(s){var r=s.parentNode,l=r.querySelector('#isle-lock'),again=false;r.classList.add('js');l.media='all';
setTimeout(function(){if(!r.dataset.on){r.classList.remove('js');l.media='not all'}},15000);
try{var n=performance.getEntriesByType('navigation')[0],ours=document.referrer.indexOf(location.origin+'/')===0;
if(localStorage.getItem('island_home')==='1'&&!ours&&!(n&&n.type==='back_forward')&&!/[?&]island=1/.test(location.search)){location.replace('/public-library'+location.search);return}
again=Date.now()-(+localStorage.getItem('island_last')||0)<72e6}catch(e){}
if(again||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
var line='Once upon an island',i=0;r.typing=new Promise(function(ok){(function next(){var p=r.querySelector('#typed');if(p)p.textContent=line.slice(0,r.dataset.hurry?i=line.length:++i);if(i>=line.length)ok();else setTimeout(next,p?50+Math.random()*44:20)})()})
})(document.currentScript)`;

/**
 * @param {object}   o
 * @param {string}   o.base      where the pictures are, with a slash at the end: '/island/v1/'
 * @param {{main:string, more:string, sound:string}} o.app   the three scripts, each with its version
 * @param {string}   o.latest    '/api/island', which answers { reads: { horror: 9, … } }
 * @param {object[]} o.places    PLACES, each with its newest stories first: shelf [{ title, by, slug, on, cover, free }].
 *        on: '2027-01-22', the day it came out, London. free: 'always', or the last millisecond of its free week, or null
 * @param {object[]} o.stars     STARS, with won: true on the editions that have a winner
 * @param {{slug:string, title:string}[]} o.onSale   every book in the shop today
 * @param {{stories:number, books:number}} o.counts
 * @param {string}   o.shopLine  bookstoreSentence()
 */
export function islandHtml({ base, app, latest, places, stars, onSale, counts, shopLine }) {
  const line = (p) => (p.id === 'home' && counts.stories ? `The homepage you know. ${count(counts.stories)} stories, always open.` : p.line);
  const data = { base, app, latest, places: places.map((p) => ({ ...p, line: line(p) })), stars, onSale };
  const signs = places.map((p) => `<a class="sign${KIND[p.id] ? ` ${KIND[p.id]}` : ''}" data-place="${p.id}" href="${esc(p.href)}"><b>${esc(p.name)}</b><i></i></a>`).join('');
  const shelves = [counts.stories && `${count(counts.stories)} stories to read`, counts.books && `${count(counts.books)} books in the shop`].filter(Boolean).join(', ');
  return `<style>${ISLAND_CSS}#island{--still:url(${base}first-day.webp)}</style>`
    + '<style id="isle-lock" media="not all">html,body{height:100%;overflow:hidden;overscroll-behavior:none;background:#0b2f48}</style>'
    + `<script>${FIRST}</script><script async src="${esc(app.main)}"></script>`
    + '<main id="stage">'
    + '<canvas id="sea" role="img" aria-label="The island of Calvary Scribblings: a castle above a waterfall, a town square with a clock tower flying the Nigerian and British flags, a heart-shaped lagoon, a beach with the island’s name and Story Island’s own flag, a harbour town, and two small islands close by: one is Home, the other holds the paperbacks."></canvas>'
    + '<div id="air" aria-hidden="true"></div><canvas id="lights" aria-hidden="true"></canvas>'
    + `<nav id="signs" aria-label="Places on the island">${signs}</nav>`
    + '<canvas id="sparks" aria-hidden="true"></canvas><div id="names"></div>'
    + '<header id="top"><h1 id="name">Calvary Scribblings</h1><p id="ask">Where would you like to land?</p></header>'
    + '<button class="chip" id="back" aria-label="Back to the island" hidden>‹ <span class="l">Back to the island</span><span class="i">Island</span></button>'
    + '<button class="chip" id="up" hidden></button>'
    + '<div id="bar"><button class="chip" id="eye"></button><button class="chip" id="snap" aria-label="Make a postcard of this view"></button><button class="chip" id="clock" aria-expanded="false" aria-controls="skies"></button><button class="chip" id="ear" aria-pressed="false"></button></div>'
    + '<div id="skies" role="region" aria-label="Time and weather"></div>'
    + '<button class="chip" id="toHome" hidden>‹ Home</button><button class="chip" id="toShop" hidden>Book Store ›</button>'
    + '<a class="chip" id="shopfront" href="/bookstore">Go into the shop</a><button class="chip" id="again" hidden>Open on the island again</button>'
    + '<button class="chip" id="what" aria-label="About the island" aria-expanded="false" aria-controls="about"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 10.8v7M12 6.5v.2"/></svg></button>'
    + '<p id="hint">Drag to look around. Tap a place to go there.</p>'
    + '<section id="card" aria-live="polite"></section>'
    + '<section id="about" aria-label="About the island"><h2>About the island</h2>'
    + `<p>Calvary Scribblings publishes original stories, poems and essays by a new generation of writers. Every story is free in the week it comes out, and every poem is always free. ${esc(shopLine)}</p>`
    + (shelves ? `<p>${shelves}.</p>` : '')
    + '<p class="by">Calvary Scribblings, Calvary Films and Calvary Radio make up the Calvary Universe. A Calvary Media UK publication.</p>'
    + '<div><a href="/voices">Voices of the Island</a><a class="b" href="/ai-policy">Our AI policy</a><a class="b" href="https://calvaryfilms.co.uk" target="_blank" rel="noopener">Calvary Films</a><button>Keep looking</button></div></section>'
    + '</main><div id="flash"></div>'
    + '<div id="post" role="dialog" aria-modal="true" aria-label="Your postcard"></div>'
    + '<div id="veil"><p id="typed"></p></div>'
    + `<script type="application/json" id="isle-data">${json(data)}</script>`;
}
