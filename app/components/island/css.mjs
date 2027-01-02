// The island's styles. They travel inside the island's own HTML, so they leave the page when the island does.
export const ISLAND_CSS = `#island{--ink:#1d1230;--paper:#f7f0e2;--gold:#d9b65a;--violet:#3c1a73;--night:#0a0716;--serif:'Cormorant Garamond',Georgia,serif;--caps:'Cinzel',Georgia,serif}
:where(#island) *{box-sizing:border-box;margin:0}
#island{color:var(--paper);font:600 17px/1.35 var(--serif);color-scheme:dark}
:where(#island) :is(button,a){font:inherit;color:inherit;-webkit-tap-highlight-color:transparent}
:where(#island) :focus-visible{outline:3px solid var(--gold);outline-offset:3px;border-radius:4px}
@media (prefers-reduced-motion:reduce){#island *,#island *::before,#island *::after{animation:none!important;transition:none!important}}
#stage{position:fixed;inset:0;overflow:hidden;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none}
#stage.drag{cursor:grabbing}#stage.hot{cursor:pointer}
#sea{position:absolute;inset:0;width:100%;height:100%;display:block}
#air,#signs{position:absolute;inset:0;pointer-events:none;overflow:hidden;overflow:clip}
#lights,#sparks{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
#air>*{position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform}
#hands{width:200px;height:200px;margin:-100px 0 0 -100px;transform-origin:100px 100px!important;overflow:visible}
#hands line{stroke:#15101f;stroke-linecap:round}
.gull{width:24px;height:16px;margin:-8px 0 0 -12px;transform-origin:12px 8px!important;overflow:visible}
.gull path{fill:none;stroke:#fff;stroke-width:1.9;stroke-linecap:round}
.sign{text-decoration:none;-webkit-touch-callout:none;position:absolute;left:0;top:0;border:0;background:none;padding:0;pointer-events:auto;cursor:pointer;color:var(--ink);white-space:nowrap;will-change:transform;transition:opacity .35s,visibility .35s}
.sign::before{content:'';position:absolute;inset:-9px -6px}
.sign b{display:block;font-weight:700;font-size:16px;line-height:1;padding:7px 11px 8px;background:var(--paper);border-radius:3px;box-shadow:inset 0 1px 0 #fff,0 5px 14px rgba(5,3,16,.38);transition:transform .25s,background .25s;transform-origin:50% 100%}
.sign i{position:absolute;left:50%;top:100%;width:2px;height:var(--h,16px);margin-left:-1px;background:linear-gradient(var(--paper),rgba(247,240,226,.25))}
.sign.shop b{background:var(--violet);color:#f3dfa6;font-family:var(--caps);font-weight:600;font-size:15px;padding:10px 15px;box-shadow:inset 0 0 0 1px rgba(217,182,90,.75),0 6px 18px rgba(5,3,16,.45)}
.sign.home b{background:var(--gold);color:#23123f;font-family:var(--caps);font-weight:600;font-size:16px;padding:10px 17px}
.sign.square b{background:#fffaf0;color:#3c1a73;font-family:var(--caps);font-weight:600;font-size:15px;padding:10px 15px;box-shadow:inset 0 0 0 1.5px #3c1a73,0 6px 18px rgba(5,3,16,.45)}
.sign.square em{display:block;margin-top:5px;font:italic 600 14px/1 var(--serif);color:#2c6b3c}
.sign.square em::before{content:'';display:inline-block;width:7px;height:7px;border-radius:50%;background:#2f9a4c;margin-right:5px;vertical-align:1px}
.sign.print b{background:#f3eee4;color:#1d1a16;font-family:var(--caps);font-weight:600;font-size:15px;padding:10px 15px;box-shadow:inset 0 0 0 1.5px #1d1a16,inset 0 0 0 3.5px #f3eee4,inset 0 0 0 4.2px rgba(29,26,22,.5),0 6px 18px rgba(5,3,16,.45)}
.sign em{display:block;margin-top:4px;font:italic 600 13.5px/1 var(--serif);color:#8a4b00}
.sign.square em.ed{color:#1d4f9c}.sign.square em.ed::before{display:none}
.sign.lit b{background:linear-gradient(#fff6df,#f8dd9c);box-shadow:inset 0 0 0 1px rgba(196,145,40,.55),0 0 16px rgba(255,196,84,.55),0 5px 14px rgba(5,3,16,.38)}
.sign.lit b::before{content:'';display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:50%;vertical-align:1px;background:radial-gradient(#fffbe9 20%,#ffb52e 75%);box-shadow:0 0 7px 2px rgba(255,170,40,.85)}
.sign.shop.lit b{background:linear-gradient(#4f2596,#341466);box-shadow:inset 0 0 0 1px #e6c163,0 0 18px rgba(255,196,84,.6)}
.sign.off{opacity:0;visibility:hidden;pointer-events:none}
@media(hover:hover){.sign:hover b{transform:translateY(-3px) scale(1.06);background:#fff}.sign.shop:hover b{background:#4d2391}.sign.home:hover b{background:#eccb72}}
@media(max-width:700px){.sign b{font-size:15px;padding:5px 8px 6px}.sign.shop b,.sign.home b,.sign.square b,.sign.print b{font-size:14px;padding:8px 12px}}
.pin{text-decoration:none;-webkit-touch-callout:none;position:absolute;left:0;top:0;border:0;background:none;padding:0;pointer-events:auto;cursor:pointer;will-change:transform}
.pin b{position:absolute;left:50%;bottom:100%;transform:translateX(-50%) translateY(6px);opacity:0;pointer-events:none;background:var(--paper);color:var(--ink);padding:7px 11px 8px;border-radius:3px;font-size:15.5px;line-height:1.1;font-weight:700;text-align:center;width:max-content;max-width:190px;box-shadow:0 6px 18px rgba(5,3,16,.45);transition:opacity .45s,transform .45s}
.pin b em{display:block;font-weight:600;font-size:14px;margin-top:3px;color:#5a4680}
.pin.on,.pin:hover,.pin:focus-visible{z-index:5}
.pin.on b,.pin:focus-visible b{opacity:1;transform:translateX(-50%)}
@media(hover:hover){.pin:hover b{opacity:1;transform:translateX(-50%)}}
#top{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom) + clamp(54px,8.5vh,92px));text-align:center;pointer-events:none;padding:0 16px;text-shadow:0 1px 3px rgba(5,12,30,.7),0 2px 26px rgba(5,12,30,.75);transition:opacity .5s}
#island h1{font:600 clamp(22px,min(7.8vw,3.6vw + 16px),50px)/1.05 var(--caps);letter-spacing:.01em;white-space:nowrap}
#ask{font-style:italic;font-weight:600;font-size:clamp(19px,1.9vw,25px);margin-top:4px}
.chip{position:absolute;border:0;cursor:pointer;min-height:46px;padding:0 17px;border-radius:23px;background:rgba(12,8,28,.72);color:var(--paper);font-weight:700;font-size:16px;box-shadow:inset 0 0 0 1px rgba(217,182,90,.5),0 6px 18px rgba(0,0,0,.3);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);transition:opacity .3s,background .2s}
.chip:hover{background:rgba(40,22,78,.9)}
.chip[hidden]{display:none}
#bar{position:absolute;top:calc(env(safe-area-inset-top) + 14px);right:calc(env(safe-area-inset-right) + 14px);display:flex;gap:8px}
#bar .chip{position:static;width:46px;padding:0;display:grid;place-items:center}
#bar #eye{width:auto;padding:0 17px 0 13px;display:flex;align-items:center;gap:8px}
@media(max-width:700px){#bar{gap:7px}#bar #eye{width:46px;padding:0;justify-content:center}#eye span{display:none}}
#clock[aria-expanded=true]{background:rgba(58,32,110,.95)}
#ear[aria-pressed=true]{background:rgba(217,182,90,.95)}#ear[aria-pressed=true] svg{stroke:#23123f}
.chip svg{width:22px;height:22px;fill:none;stroke:#f0d588;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
#skies{position:absolute;right:calc(env(safe-area-inset-right) + 14px);top:calc(env(safe-area-inset-top) + 70px);width:min(372px,calc(100% - 28px));padding:13px 14px 14px;border-radius:14px;background:rgba(12,8,28,.90);box-shadow:inset 0 0 0 1px rgba(217,182,90,.45),0 18px 44px rgba(3,2,14,.5);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);opacity:0;visibility:hidden;transform:translateY(-8px);transition:opacity .25s,transform .25s,visibility .25s;cursor:default;z-index:6}
#skies.on{opacity:1;visibility:visible;transform:none}
#skies div{display:grid;grid-template-columns:repeat(var(--n,5),1fr);gap:5px}
#skies div+div{margin-top:12px}
#stage.plain #skies div:nth-of-type(2){display:none}
#skies p{grid-column:1/-1;font-size:16px;font-style:italic;color:#e6d6b3;padding:0 2px 2px}
#skies button{min-height:60px;border:0;border-radius:9px;background:rgba(255,255,255,.055);color:var(--paper);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:7px 2px 6px;font-weight:700;font-size:15px;line-height:1;transition:background .2s}
#skies button:hover{background:rgba(255,255,255,.13)}
#skies svg{width:24px;height:24px;fill:none;stroke:#f0d588;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
#skies .wait{animation:wt 1s ease-in-out infinite alternate}@keyframes wt{to{opacity:.5}}
#skies button[aria-pressed=true]{background:var(--gold);color:#23123f}#skies button[aria-pressed=true] svg{stroke:#23123f}
#back,#up{left:calc(env(safe-area-inset-left) + 14px);top:calc(env(safe-area-inset-top) + 14px)}
#up{display:flex;align-items:center;gap:8px;padding:0 17px 0 13px}#up[hidden]{display:none}
@media(max-width:700px){#up{padding:0 13px 0 10px;gap:6px}#back .l{display:none}}
@media(min-width:701px){#back .i{display:none}}
#back{gap:6px}#back:not([hidden]){display:flex;align-items:center}
#toShop{right:14px;top:56%}#toHome{left:14px;top:56%}
#hint{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom) + 18px);text-align:center;pointer-events:none;font-style:italic;font-size:17px;text-shadow:0 1px 10px rgba(0,0,0,.7);transition:opacity .6s}
#stage.up .sign,#stage.up #toHome,#stage.up #toShop,#stage.bare .sign,#stage.bare #top,#stage.bare #toHome,#stage.bare #toShop,#stage.bare #shopfront,#stage.coming .sign,#stage.coming #top,#stage.coming #hint,#stage.coming .chip{opacity:0;visibility:hidden;pointer-events:none}
.sign{transition:opacity .7s,visibility .7s}
:is(#card,#about){position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom) + 20px);width:min(430px,calc(100% - 28px));transform:translate(-50%,18px);opacity:0;visibility:hidden;pointer-events:none;background:var(--paper);color:var(--ink);border-radius:6px;padding:19px 21px 18px;box-shadow:0 18px 50px rgba(3,2,14,.55);transition:opacity .35s,transform .35s,visibility .35s}
:is(#card,#about).on{opacity:1;visibility:visible;transform:translate(-50%,0);pointer-events:auto}
:is(#card,#about) h2{font:600 23px/1.12 var(--caps)}
:is(#card,#about) p{font-size:18.5px;margin:6px 0 15px;color:#3a2a59}
:is(#card,#about) p+p{margin-top:-8px}
:is(#card,#about) .now{font-style:italic;font-size:16.5px;color:#8a4b00;margin-bottom:14px}:is(#card,#about) .now::before{content:'';display:inline-block;width:9px;height:12px;margin-right:7px;border-radius:3px 3px 2px 2px;vertical-align:-1px;background:linear-gradient(#e87c2c,#ffcf70);box-shadow:0 0 8px 1px rgba(255,160,50,.7)}
:is(#card,#about) div{display:flex;gap:10px;flex-wrap:wrap}
:is(#card,#about) a,:is(#card,#about) button{min-height:46px;display:inline-flex;align-items:center;padding:0 19px;border-radius:5px;border:0;cursor:pointer;font-weight:700;font-size:17px;text-decoration:none}
:is(#card,#about) a{background:var(--violet);color:#fbeec9}:is(#card,#about) a:hover{background:#512795}
:is(#card,#about) a.b,:is(#card,#about) button.b{background:#e6d9f6;color:#3c1a73;box-shadow:none}:is(#card,#about) a.b:hover,:is(#card,#about) button.b:hover{background:#d9c8ef}
:is(#card,#about) button{background:none;box-shadow:inset 0 0 0 1.5px #b9a7d6;color:#3c1a73}:is(#card,#about) button:hover{background:#ece2f6}
:is(#card,#about) .row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:11px;margin:0 0 16px}
:is(#card,#about) .row.one{display:block}:is(#card,#about) .row.one a{display:flex;gap:15px;align-items:center}:is(#card,#about) .row.one img{width:96px;flex:none}:is(#card,#about) .row.one span{margin-top:0;font-size:18px}:is(#card,#about) .row.one i{font-size:16px}
:is(#card,#about) .row a{display:block;min-height:0;padding:0;border-radius:3px;background:none;color:var(--ink);font-size:15px;line-height:1.16;font-weight:700;white-space:normal}
:is(#card,#about) .row a:hover{background:none}:is(#card,#about) .row a:hover img{transform:translateY(-3px);box-shadow:0 10px 20px rgba(20,8,48,.42)}
:is(#card,#about) .row img{display:block;width:100%;height:auto;aspect-ratio:2/3;border-radius:3px;background:#1a1230;box-shadow:0 5px 13px rgba(20,8,48,.34);transition:transform .25s,box-shadow .25s}
:is(#card,#about) .row span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;margin-top:8px;text-wrap:balance}
:is(#card,#about) .row i{display:block;font-weight:600;font-size:14px;line-height:1.15;color:#5a4680;margin-top:3px;letter-spacing:-.005em}
@media(min-width:900px){:is(#card,#about){left:auto;right:clamp(28px,7vw,130px);bottom:auto;top:52%;width:430px;transform:translate(18px,-50%)}:is(#card,#about).on{transform:translate(0,-50%)}}
@media(max-width:380px){:is(#card,#about){padding:16px 16px 15px}:is(#card,#about) .row{gap:9px}}
@media(max-width:899px) and (min-aspect-ratio:135/100){:is(#card,#about){left:auto;right:max(16px,env(safe-area-inset-right));bottom:auto;top:calc(50% + 24px);width:min(380px,46%);transform:translate(18px,-50%);padding:13px 16px 13px}:is(#card,#about).on{transform:translate(0,-50%)}:is(#card,#about) h2{font-size:20px}:is(#card,#about) p{font-size:16px;margin:4px 0 10px}:is(#card,#about) .row{margin-bottom:11px}:is(#card,#about) .row span{-webkit-line-clamp:1;font-size:14px;margin-top:5px}:is(#card,#about) .row i{display:none}:is(#card,#about) a,:is(#card,#about) button{min-height:42px;padding:0 14px;font-size:16px}#top{bottom:30px}#hint{bottom:8px;font-size:15px}}
@media(max-height:470px){:is(#card,#about){max-height:calc(100% - 76px);overflow:auto}:is(#card,#about) .row{grid-template-columns:repeat(3,76px)}:is(#card,#about) .row span{display:none}.sign b{font-size:13.5px;padding:4px 7px 5px}.sign em{font-size:12px;margin-top:2px}.sign.shop b,.sign.home b,.sign.square b,.sign.print b{font-size:13px;padding:6px 9px}#skies{max-height:calc(100% - 84px);overflow:auto}}
/* the stars that carry a name */
.star{position:absolute;left:0;top:0;border:0;background:none;padding:6px 8px;color:#f7ecd0;cursor:pointer;font:600 15px/1.15 var(--caps);white-space:nowrap;text-align:left;text-shadow:0 1px 8px rgba(2,2,16,.9);pointer-events:auto;will-change:transform;opacity:0;transition:opacity .8s}
.star em{display:block;font:italic 600 15px/1.2 var(--serif);color:#cdbf9c;margin-top:2px}
#names{position:absolute;inset:0;pointer-events:none;overflow:hidden;visibility:hidden}#stage.up #names{visibility:visible}
/* a postcard */
#post{position:fixed;inset:0;z-index:8;display:grid;place-items:center;align-content:center;gap:18px;padding:calc(env(safe-area-inset-top) + 18px) 18px calc(env(safe-area-inset-bottom) + 18px);background:rgba(8,5,22,.78);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);opacity:0;visibility:hidden;transition:opacity .35s,visibility .35s;cursor:default;touch-action:auto}
#post.on{opacity:1;visibility:visible}
#post img{display:block;max-width:min(88vw,640px);max-height:calc(100dvh - 190px);border-radius:3px;box-shadow:0 26px 70px rgba(0,0,0,.6);transform:translateY(46px) rotate(-5deg) scale(.94);transition:transform .7s cubic-bezier(.2,.9,.25,1.12);-webkit-touch-callout:default;user-select:auto;-webkit-user-select:auto;pointer-events:auto}
#post.on img{transform:rotate(-1.2deg)}
#post div{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
#post button,#post a{min-height:46px;display:inline-flex;align-items:center;padding:0 21px;border-radius:23px;border:0;cursor:pointer;font-weight:700;font-size:17px;text-decoration:none;background:rgba(247,240,226,.14);color:var(--paper);box-shadow:inset 0 0 0 1px rgba(247,240,226,.4)}
#post .go{background:var(--gold);color:#23123f;box-shadow:none}
#post p{font-style:italic;font-size:17px;text-align:center;max-width:30em;color:#e9dcc0}
#flash{position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:7}#flash.on{animation:fl .5s ease-out}@keyframes fl{0%{opacity:0}12%{opacity:.85}100%{opacity:0}}
@media(max-height:700px) and (min-width:701px){#top{bottom:40px}#island h1{font-size:29px}#ask{font-size:18px;margin-top:1px}#hint{bottom:10px;font-size:15px}}
#veil{position:fixed;inset:0;background:#0a0716;display:grid;place-items:center;transition:opacity 1.9s;z-index:9}
#veil.gone{opacity:0;pointer-events:none}#veil.quick{transition-duration:.42s}
#veil p{font:italic 500 clamp(25px,5vw,40px)/1.2 var(--serif);color:#f2e6cb;min-height:1.2em}
#veil p::after{content:'';display:inline-block;width:2px;height:.95em;margin-left:5px;vertical-align:-.12em;background:#d9b65a;animation:bl .8s steps(1) infinite}
@keyframes bl{50%{opacity:0}}
.sign[hidden]{display:none}
:is(#card,#about) .row img.none{visibility:hidden}
:is(#card,#about) .row u{display:block;text-decoration:none;font-weight:700;font-size:13.5px;line-height:1.2;color:#256034;margin-top:4px}
:is(#card,#about) .say{font-size:16.5px;color:#256034;margin-top:-6px}
/* what the island is, and who made it: in the page from the start, so that it can be read without scripts */
#about p+p{margin-top:-6px}#about .by{font-size:16px;color:#5a4680}:is(#card,#about) p{text-wrap:pretty}
#what{left:calc(env(safe-area-inset-left) + 14px);bottom:calc(env(safe-area-inset-bottom) + 14px);width:42px;min-height:42px;padding:0;border-radius:50%;display:grid;place-items:center}
#stage.reading :is(#what,#shopfront),#stage.up #what{opacity:0;visibility:hidden;pointer-events:none}#what svg{width:20px;height:20px;stroke-width:2.1}
/* the way into the shop itself, from the harbour */
#shopfront{display:none;left:50%;bottom:calc(env(safe-area-inset-bottom) + 14px);transform:translateX(-50%);align-items:center;white-space:nowrap;text-decoration:none;background:var(--violet);color:#f3dfa6;box-shadow:inset 0 0 0 1px rgba(217,182,90,.75),0 6px 18px rgba(5,3,16,.45)}
#shopfront:hover{background:#4d2391}#stage.intown #shopfront{display:inline-flex}
/* and the way back to the island as the front door, for a reader who opens at Home */
#again{left:50%;bottom:calc(env(safe-area-inset-bottom) + 14px);transform:translateX(-50%);white-space:nowrap}#stage:is(.intown,.reading,.up,.bare) #again{opacity:0;visibility:hidden;pointer-events:none}
/* with a button at the foot of the screen the words move up, and a message takes the place of the line under the title */
#stage:is(.intown,.homed) :is(#top,#hint){bottom:calc(env(safe-area-inset-bottom) + clamp(74px,10.5vh,112px))}#ask{transition:opacity .3s}#stage.telling:is(.intown,.homed) #ask{opacity:0}
@media(max-width:700px){#hint{padding:0 64px;font-size:16px;line-height:1.2;text-wrap:balance}#stage:not(.intown,.homed) #hint{bottom:calc(env(safe-area-inset-bottom) + 13px)}#stage:not(.intown,.homed) #top{bottom:calc(env(safe-area-inset-bottom) + clamp(62px,9vh,92px))}}
@media(max-height:470px){#stage:is(.intown,.homed) :is(#top,#hint){bottom:56px}#stage:is(.intown,.homed) #ask{display:none}#what{bottom:8px}:is(#shopfront,#again){bottom:8px;min-height:40px}#stage.telling:is(.intown,.homed) #top{opacity:0!important}:is(#card,#about) .row u{font-size:12px;white-space:nowrap}}
/* without scripts, or if the pictures never come: one still picture, and every place as a plain link */
#island:not(.js) #stage{position:static;display:flex;flex-direction:column;align-items:center;gap:24px;min-height:100dvh;overflow:visible;touch-action:auto;cursor:auto;user-select:auto;-webkit-user-select:auto;padding:46vh 16px 44px;background:#0b2f48 var(--still) 42% 0/auto 54vh no-repeat}
#island:not(.js) :is(canvas,#air,#names,#bar,.chip,#skies,#hint,#card,#veil,#post,#flash){display:none!important}
#island:not(.js) #top{position:static;order:1}
#island:not(.js) #signs{position:static;order:2;display:flex;flex-wrap:wrap;justify-content:center;gap:12px;max-width:720px;overflow:visible;pointer-events:auto}
#island:not(.js) .sign{position:static;transform:none;opacity:1;visibility:visible;pointer-events:auto}#island:not(.js) .sign i{display:none}
#island:not(.js) #about{position:static;order:3;transform:none;opacity:1;visibility:visible;pointer-events:auto;width:min(560px,100%)}#island:not(.js) #about button{display:none}
`;
