/* The island's sounds. Every one is made from noise and a few tuned tones: there are no recordings. The sea is made beforehand and kept in sea.mp3; the rest is made here. */
window.IslandSound=window.IslandSound||(()=>{let seaAt='sea.mp3';
const R=(a,b)=>a+Math.random()*(b-a), P2=Math.PI*2;
/* ---------- raw materials ---------- */
function buf(ctx,sec,fill,ch=1){const n=Math.round(sec*ctx.sampleRate),b=ctx.createBuffer(ch,n,ctx.sampleRate);for(let c=0;c<ch;c++)fill(b.getChannelData(c),ctx.sampleRate,n,c);return b}
function looped(ctx,sec,gen){const sr=ctx.sampleRate,f=Math.round(sr*.6),n=Math.round(sec*sr),x=new Float32Array(n+f);gen(x,sr);return buf(ctx,sec,d=>{for(let i=0;i<n;i++)d[i]=x[i];for(let i=0;i<f;i++){const k=i/f,a=Math.sqrt(k),b=Math.sqrt(1-k);d[i]=x[i]*a+x[n+i]*b}})}
const white=x=>{for(let i=0;i<x.length;i++)x[i]=Math.random()*2-1};
const pink=x=>{let a=0,b=0,c=0,d=0,e=0,f=0,g=0;for(let i=0;i<x.length;i++){const w=Math.random()*2-1;a=.99886*a+w*.0555179;b=.99332*b+w*.0750759;c=.969*c+w*.153852;d=.8665*d+w*.3104856;e=.55*e+w*.5329522;f=-.7616*f-w*.016898;x[i]=(a+b+c+d+e+f+g+w*.5362)*.115;g=w*.115926}};
const brown=x=>{let l=0;for(let i=0;i<x.length;i++){l=(l+.02*(Math.random()*2-1))/1.02;x[i]=l*3.2}};
function crickets(ctx,fc,pulses,gap,rate,sec){return buf(ctx,sec,(d,sr,n)=>{let t=R(0,.2);while(t<sec-.35){const a=R(.7,1);for(let p=0;p<pulses;p++){const s=Math.round((t+p*gap)*sr),L=Math.round(.017*sr);for(let i=0;i<L&&s+i<n;i++){const e=Math.sin(Math.PI*i/L);d[s+i]+=e*e*a*(.72+.28*p/pulses)*Math.sin(P2*fc*(1-.006*i/L)*i/sr)}}t+=1/rate*R(.88,1.16)+(Math.random()<.10?R(.5,1.1):0)}})}
function trill(ctx,fc,pps,sec){return buf(ctx,sec,(d,sr,n)=>{const q=Math.round(sec*pps)/sec,f=Math.round(fc*sec)/sec;for(let i=0;i<n;i++){const t=i/sr,e=Math.max(0,Math.sin(P2*q*t)),w=Math.sin(P2*t/sec)*.7+Math.sin(P2*3*t/sec+1)*.3;d[i]=e*e*Math.sin(P2*f*t)*Math.pow(Math.max(0,Math.min(1,w*1.6+.25)),1.5)}})}
function phrase(ctx){const k=Math.floor(R(3,8)),base=R(2300,4300),sec=k*.16+.3;return buf(ctx,sec,(d,sr,n)=>{let t=.02;const up=Math.random()<.5;for(let j=0;j<k;j++){const L=R(.05,.13),f0=base*R(.86,1.18),f1=f0*(up?R(1.06,1.5):R(.66,.96)),s=Math.round(t*sr),m=Math.round(L*sr);let ph=0;for(let i=0;i<m&&s+i<n;i++){const u=i/m,f=f0*Math.pow(f1/f0,u)*(1+.018*Math.sin(P2*36*i/sr));ph+=P2*f/sr;d[s+i]+=Math.pow(Math.sin(Math.PI*u),1.3)*(Math.sin(ph)+.12*Math.sin(2*ph))*.8}t+=L+R(.025,.085)}})}
function gull(ctx){const k=Math.floor(R(3,6)),sec=.75+k*.36;return buf(ctx,sec,(d,sr,n)=>{let t=.02;for(let j=0;j<k+1;j++){const L=j===0?.62:R(.22,.30),b=R(.94,1.06)*(j===0?1:1.07),s=Math.round(t*sr),m=Math.round(L*sr);let ph=0;for(let i=0;i<m&&s+i<n;i++){const u=i/m,f=b*(u<.16?760+(1180-760)*u/.16:u<.55?1180-90*(u-.16)/.39:1090-430*(u-.55)/.45);ph+=P2*f/sr;const e=Math.min(1,u/.07)*Math.pow(Math.max(0,1-u),.55),am=1-.20*(.5+.5*Math.sin(P2*64*i/sr));let y=0;for(let h=1;h<=6;h++)y+=[.50,.85,1,.62,.30,.14][h-1]*Math.sin(h*ph);d[s+i]+=y*e*am*.26*(j===0?1:.85)}t+=L+R(.05,.11)}})}
function drops(ctx,sec,per){return buf(ctx,sec,(d,sr,n)=>{for(let k=0;k<sec*per;k++){const s=Math.floor(Math.random()*n),f=R(1400,4200),L=Math.round(R(.006,.020)*sr),a=Math.pow(Math.random(),2.6)*.9;for(let i=0;i<L*4;i++)d[(s+i)%n]+=a*Math.exp(-i/L)*Math.sin(P2*f*(1+.25*i/(L*4))*i/sr)}},2)}
function crackle(ctx,sec){return buf(ctx,sec,(d,sr,n)=>{let t=0;while(t<sec){const burst=Math.random()<.22?Math.floor(R(3,9)):1;for(let b=0;b<burst;b++){const s=Math.floor((t+b*R(.008,.05))*sr),L=Math.round(R(.0006,.0045)*sr),a=Math.pow(Math.random(),1.9);let p=0;for(let i=0;i<L*5;i++){const w=Math.random()*2-1,y=w-p;p=w;d[(s+i)%n]+=y*a*Math.exp(-i/L)*.7}}t+=R(.02,.30)}})}
function bell(ctx,f){const sec=7;return buf(ctx,sec,(d,sr,n)=>{const pt=[[.5,.42,6.2],[1,.9,5],[1.19,.55,3.9],[1.5,.34,3],[2,.62,2.5],[2.51,.22,1.7],[2.66,.20,1.5],[3.01,.17,1.1],[4.16,.12,.7],[5.43,.07,.45]];for(let i=0;i<n;i++){const t=i/sr;let y=0;for(const[r,a,dc]of pt)y+=a*Math.exp(-t/dc*1.9)*Math.sin(P2*f*r*t);d[i]=y*.24*Math.min(1,t/.004)*Math.min(1,(sec-t)/.5)}})}
function hoot(ctx){const sec=3.1;return buf(ctx,sec,(d,sr,n)=>{for(const[t,L,a]of[[.05,.55,1],[1.15,.18,.7],[1.42,.18,.8],[1.72,.75,1]]){const s=Math.round(t*sr),m=Math.round(L*sr);let ph=0;for(let i=0;i<m&&s+i<n;i++){const u=i/m,f=356*(1+.028*Math.sin(Math.PI*u))*(1+.006*Math.sin(P2*6*i/sr));ph+=P2*f/sr;d[s+i]+=a*Math.pow(Math.sin(Math.PI*Math.min(1,u*1.02)),.7)*(Math.sin(ph)+.16*Math.sin(2*ph))*.6}}})}
/* ---------- the island, as a mixing desk ---------- */
function build(ctx,out){
  let wait=250;const later=f=>{if(typeof OfflineAudioContext!=='undefined'&&ctx instanceof OfflineAudioContext)f();else setTimeout(f,wait+=70)};      // the slow ones are made one at a time, so that the island never stutters
  const G=v=>{const g=ctx.createGain();g.gain.value=v;return g},F=(type,f,q=.7)=>{const b=ctx.createBiquadFilter();b.type=type;b.frequency.value=f;b.Q.value=q;return b},pan=p=>{if(!ctx.createStereoPanner)return G(1);const s=ctx.createStereoPanner();s.pan.value=p;return s},chain=(...n)=>{for(let i=0;i<n.length-1;i++)n[i].connect(n[i+1]);return n[0]};
  const B={w:looped(ctx,5,white),p:looped(ctx,9,pink),b:looped(ctx,11,brown)},loop=(b,rate=1)=>{const s=ctx.createBufferSource();s.buffer=b;s.loop=true;s.playbackRate.value=rate;s.start(0,Math.random()*b.duration*.9);return s};
  const hush=F('lowpass',16000,.3),master=G(0),lim=ctx.createDynamicsCompressor();lim.threshold.value=-13;lim.ratio.value=5;lim.attack.value=.012;lim.release.value=.28;chain(hush,lim,master,out);
  const bus={};for(const k of['waves','lap','wind','gusts','crickets','birds','gulls','rain','fall','fire','rig','owl','bell','thunder'])bus[k]=(g=>{g.connect(hush);return g})(G(0));
  /* the sea */
  chain(loop(B.b),F('lowpass',190),G(.34),bus.waves);chain(loop(B.p,.83),F('bandpass',560,.35),G(.085),bus.waves);
  const surf=[-.55,.05,.6].map((x,i)=>{const lp=F('lowpass',360,.4),g=G(.05),hp=F('highpass',1700,.4),h=G(0),o=pan(x);chain(loop(B.p,.9+i*.07),lp,g,o);chain(loop(B.w,.95-i*.06),hp,F('lowpass',7200,.3),h,o);o.connect(bus.waves);return{lp,g,h,next:i*3.1}});
  function surge(s,t){const a=R(.55,1),r=R(1.9,2.9),d=R(4.2,6.4);const g=s.g.gain,f=s.lp.frequency,h=s.h.gain;g.setTargetAtTime(.52*a,t,r*.42);g.setTargetAtTime(.05,t+r,d*.30);f.setTargetAtTime(1050*a+260,t,r*.45);f.setTargetAtTime(340,t+r*1.05,d*.26);h.setTargetAtTime(.090*a,t+r*.72,.34);h.setTargetAtTime(0,t+r*1.28,d*.27);s.next=t+r+d*R(.72,1.05)}
  chain(loop(B.p,1.3),F('bandpass',820,.8),G(.20),bus.lap);
  /* the wind */
  const wf=F('bandpass',430,.75),wg=G(.5);chain(loop(B.p,.7),wf,wg,bus.wind);const gf=F('bandpass',980,7),gg=G(.5);chain(loop(B.p,1.1),gf,gg,bus.gusts);
  /* after dark */
  [[4180,4,.033,2.5,7.3,-.6,.40],[4520,3,.030,3.1,6.1,.5,.34],[4870,5,.028,1.9,8.7,.15,.26],[5230,3,.026,2.8,5.3,-.25,.16]].forEach(([f,p,g,r,s,x,v])=>chain(loop(crickets(ctx,f,p,g,r,s)),pan(x),G(v),bus.crickets));later(()=>chain(loop(trill(ctx,2960,44,13)),pan(.75),G(.045),bus.crickets));
  /* weather */
  chain(loop(B.w,1),F('highpass',900,.4),F('lowpass',8200,.3),G(.20),bus.rain);chain(loop(B.p,.8),F('lowpass',750,.4),G(.42),bus.rain);later(()=>chain(loop(drops(ctx,6,60)),G(.20),bus.rain));
  /* places */
  chain(loop(B.w,.9),F('bandpass',1250,.35),F('lowpass',5200,.3),G(.30),bus.fall);chain(loop(B.b,1.2),F('lowpass',420),G(.30),bus.fall);
  later(()=>chain(loop(crackle(ctx,7)),F('highpass',700,.5),G(.55),bus.fire));chain(loop(B.b,1.5),F('bandpass',230,.6),G(.34),bus.fire);
  const one=(b,to,g,t,x=0,rate=1)=>{const s=ctx.createBufferSource();s.buffer=b;s.playbackRate.value=rate;const q=G(g);chain(s,q,pan(x),to);s.start(t)};
  const bank={birds:[],gulls:[],get bell(){return this.b||(this.b=bell(ctx,294))},get hoot(){return this.h||(this.h=hoot(ctx))}};for(let i=0;i<9;i++)later(()=>bank.birds.push(phrase(ctx)));for(let i=0;i<3;i++)later(()=>bank.gulls.push(gull(ctx)));later(()=>bank.bell);later(()=>bank.hoot);
  const far=F('lowpass',2900,.4),farG=F('highpass',500,.4);chain(far,farG,bus.gulls);
  const due={birds:0,gulls:0,rig:0,owl:0};let mix={};
  /* schedule everything that happens between now and a few seconds ahead */
  function ahead(t0,t1){
    for(const s of surf)while(s.next<t1)surge(s,Math.max(t0,s.next));
    wf.frequency.setTargetAtTime(430+R(-150,210),t0,1.8);wg.gain.setTargetAtTime(R(.30,.75),t0,1.6);gf.frequency.setTargetAtTime(R(760,1320),t0,1.3);gg.gain.setTargetAtTime(R(.1,.8),t0,1.1);
    const go=(k,gap,fn)=>{if(!(mix[k]>.01)){due[k]=Math.max(due[k],t0+R(.5,3));return}if(!due[k])due[k]=t0+R(.3,gap[1]*.5);while(due[k]<t1){fn(Math.max(t0,due[k]));due[k]+=R(...gap)/Math.max(.35,mix[k])}};
    bank.birds.length&&go('birds',[.7,2.9],t=>one(bank.birds[Math.floor(R(0,bank.birds.length))],bus.birds,R(.10,.34),t,R(-.9,.9),R(.88,1.16)));
    bank.gulls.length&&go('gulls',[11,26],t=>one(bank.gulls[Math.floor(R(0,bank.gulls.length))],far,R(.16,.36),t,R(-.8,.8),R(.92,1.08)));
    go('rig',[1.6,4.6],t=>{const o=ctx.createOscillator(),p=ctx.createOscillator(),g=G(0),f=R(1850,2350);o.frequency.value=f;p.frequency.value=f*1.593;const e=g.gain,a=R(.03,.085);e.setValueAtTime(0,t);e.linearRampToValueAtTime(a,t+.002);e.exponentialRampToValueAtTime(.0005,t+R(.25,.5));chain(o,g,pan(R(-.6,.6)),bus.rig);p.connect(g);o.start(t);p.start(t);o.stop(t+.6);p.stop(t+.6)});
    go('owl',[13,24],t=>one(bank.hoot,bus.owl,.5,t,-.35,R(.96,1.03)))}
  function set(m,t,tc=1.1){mix=m;for(const k in bus)if(k!=='bell'&&k!=='thunder')bus[k].gain.setTargetAtTime(m[k]||0,t,tc);hush.frequency.setTargetAtTime(m.snow?5200:16000,t,1.5)}
  bus.bell.gain.value=1;bus.thunder.gain.value=1;
  function strike(n,t,g=.34){for(let i=0;i<n;i++)one(bank.bell,bus.bell,g,t+i*2.1,.05)}
  function thunder(t,a=1){const s=loop(B.b,R(.55,.8)),lp=F('lowpass',R(110,190),.5),g=G(0),x=pan(R(-.5,.5));chain(s,lp,g,x,bus.thunder);const e=g.gain;e.setValueAtTime(0,t);let u=t;const n=Math.floor(R(3,6));for(let i=0;i<n;i++){const pk=a*R(.35,.95)*(1-i/(n+1.5));e.linearRampToValueAtTime(pk,u+=R(.05,.45));e.linearRampToValueAtTime(pk*.35,u+=R(.25,.8))}e.setTargetAtTime(0,u,1.5);s.stop(u+9)}
  /* fireworks, heard a moment after they are seen; a place being lit; a shutter */
  const env=(g,pts)=>{g.setValueAtTime(pts[0][1],pts[0][0]);for(const[t,v]of pts.slice(1))g.linearRampToValueAtTime(v,t)},cut=(s,t)=>s.stop(t);
  function boom(t,a=1,x=0){const o=pan(x*.8);o.connect(hush);const s=loop(B.b,R(.9,1.25)),lp=F('lowpass',R(95,150),.6),g=G(0);chain(s,lp,g,o);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1.15*a,t+.012);g.gain.setTargetAtTime(0,t+.05,.22);cut(s,t+2);
    const c=loop(B.w,1),bp=F('bandpass',R(900,1600),.5),h=G(0);chain(c,bp,h,o);h.gain.setValueAtTime(0,t);h.gain.linearRampToValueAtTime(.16*a,t+.004);h.gain.setTargetAtTime(0,t+.02,.05);cut(c,t+.6);
    if(Math.random()<.6){const k=ctx.createBufferSource();k.buffer=bank.crk||(bank.crk=crackle(ctx,1.6));const q=G(0);chain(k,F('highpass',1800,.5),q,o);env(q.gain,[[t+.35,0],[t+.55,.20*a],[t+1.7,0]]);k.start(t+.35);k.stop(t+1.9)}}
  function whistle(t,x=0){const o=ctx.createOscillator(),g=G(0);o.type='sine';o.frequency.setValueAtTime(R(700,900),t);o.frequency.exponentialRampToValueAtTime(R(1700,2400),t+.75);chain(o,g,pan(x*.8),hush);env(g.gain,[[t,0],[t+.1,.012],[t+.6,.016],[t+.8,0]]);o.start(t);o.stop(t+.85)}
  function chime(t,all){const N=all?[523.3,659.3,784,1046.5,1318.5,1568,2093]:[784,1046.5,1318.5];N.forEach((f,i)=>{for(const[m,a,d]of[[1,.11,1.5],[2.01,.035,.8],[3.9,.012,.35]]){const o=ctx.createOscillator(),g=G(0),u=t+i*(all?.13:.11);o.frequency.value=f*m;chain(o,g,pan((i/(N.length-1)-.5)*.7),hush);g.gain.setValueAtTime(0,u);g.gain.linearRampToValueAtTime(a,u+.008);g.gain.setTargetAtTime(0,u+.02,d*.32);o.start(u);o.stop(u+d*2)}})}
  function click(t){for(const[u,a,f]of[[0,.30,2600],[.075,.22,1900]]){const s=loop(B.w,1),g=G(0);chain(s,F('bandpass',f,1.2),g,hush);g.gain.setValueAtTime(0,t+u);g.gain.linearRampToValueAtTime(a,t+u+.002);g.gain.setTargetAtTime(0,t+u+.006,.012);cut(s,t+u+.12)}}
  return{ahead,set,strike,thunder,boom,whistle,chime,click,master}}
/* ---------- the switch ----------
   An iPhone on silent mutes sound that a page makes for itself, but not an ordinary sound file. So the sea is a file: it plays whatever the side switch says, and while it plays the rest is heard as well. */
let ctx=null,I=null,an=null,on=false,timer=0,last={},bed=null,sea=0;const LOUD=1.5;
function hushed(){const n=2000,b=new DataView(new ArrayBuffer(44+n)),t=(o,w)=>{for(let i=0;i<w.length;i++)b.setUint8(o+i,w.charCodeAt(i))};t(0,'RIFF');b.setUint32(4,36+n,true);t(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);b.setUint32(24,8000,true);b.setUint32(28,8000,true);b.setUint16(32,1,true);b.setUint16(34,8,true);t(36,'data');b.setUint32(40,n,true);for(let i=0;i<n;i++)b.setUint8(44+i,128);return URL.createObjectURL(new Blob([b.buffer],{type:'audio/wav'}))}      // a quarter of a second of nothing, to hold the place until the sea has loaded
const roll=()=>{if(on&&bed&&bed.paused&&!document.hidden)bed.play().catch(()=>{})};
function tide(){if(sea)return;sea=1;fetch(seaAt).then(r=>r.ok?r.blob():Promise.reject()).then(b=>{bed.src=URL.createObjectURL(new Blob([b],{type:'audio/mpeg'}));sea=2;level0();if(on)bed.play().catch(()=>{})}).catch(()=>{sea=0})}
const level0=()=>{if(bed)try{bed.volume=Math.max(0,Math.min(1,.16+1.02*(last.waves||0)))}catch{}};
function tick(){if(!on||!ctx||!I||ctx.state!=='running')return;const t=ctx.currentTime;I.ahead(t+.05,t+2.6)}
/* Everything a phone insists on happens inside the press itself, before anything is waited for. */
async function start(){const A=window.AudioContext||window.webkitAudioContext;if(!A)return false;on=true;
  if(!bed){bed=new Audio(hushed());bed.loop=true;bed.setAttribute('playsinline','');bed.setAttribute('x-webkit-airplay','deny');bed.disableRemotePlayback=true}
  try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
  const a=bed.play();a&&a.catch(()=>{});tide();
  if(!ctx){ctx=new A({latencyHint:'playback'});an=ctx.createAnalyser();an.fftSize=2048;an.connect(ctx.destination);ctx.onstatechange=()=>{if(on&&!document.hidden&&ctx.state!=='running')setTimeout(()=>{if(on&&!document.hidden)ctx.resume().catch(()=>{})},300)}}
  const r=ctx.resume(),s=ctx.createBufferSource();s.buffer=ctx.createBuffer(1,64,ctx.sampleRate);s.connect(ctx.destination);s.start(0);
  const wait=ms=>new Promise(f=>setTimeout(f,ms));await Promise.race([r,wait(1500)]).catch(()=>{});await wait(30);if(!on)return false;
  const t=()=>ctx.currentTime;if(!I){I=build(ctx,an);I.strike(1,t()+.05,.20)}I.set(last,t(),.25);level0();I.master.gain.setTargetAtTime(LOUD,t(),.35);tick();clearInterval(timer);timer=setInterval(tick,2000);
  return ctx.state==='running'||!bed.paused}
function stop(){on=false;clearInterval(timer);if(bed)bed.pause();if(ctx&&I){I.master.gain.setTargetAtTime(0,ctx.currentTime,.2);setTimeout(()=>{if(!on)ctx.suspend()},1200)}}
if(typeof document!=='undefined'){
  document.addEventListener('visibilitychange',()=>{if(!ctx||!on)return;if(document.hidden){ctx.suspend();bed.pause()}else{ctx.resume().catch(()=>{});roll()}});
  const again=()=>{if(!on||!ctx)return;if(ctx.state!=='running')ctx.resume().catch(()=>{});roll()};for(const e of['touchend','click','keydown'])addEventListener(e,again,{capture:true,passive:true})}      // after a call or another app, the next touch brings it back
let wave=null;function level(){if(!on||!an)return 0;wave=wave||new Float32Array(an.fftSize);an.getFloatTimeDomainData(wave);let s=0;for(const x of wave)s+=x*x;return Math.max(0,Math.min(1,(10*Math.log10(s/wave.length+1e-9)+44)/30))}
const desk={build,start,stop,level,get on(){return on},get state(){return{ctx:ctx&&ctx.state,bed:bed&&!bed.paused,sea}},mix(m){last=m;if(on&&I){I.set(m,ctx.currentTime);level0()}},strike(n,g){if(on&&I)I.strike(n,ctx.currentTime+.05,g)},thunder(d,a){if(on&&I)I.thunder(ctx.currentTime+d,a)},boom(a,x){if(on&&I)I.boom(ctx.currentTime+.32,a,x)},whistle(x){if(on&&I)I.whistle(ctx.currentTime+.05,x)},chime(all){if(on&&I)I.chime(ctx.currentTime+.05,all)},click(){if(on&&I)I.click(ctx.currentTime+.01)}};
return at=>{seaAt=at;return desk}})();
