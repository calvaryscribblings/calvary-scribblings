/* The island's lights and its calendar: the places you have lit, the lanterns of people who are reading, the stars that carry a name, fireworks, Christmas, and postcards.
   Everything here is drawn over the picture on two clear sheets: #lights, wiped for every frame, and #sparks, where a firework's trail is left to fade. */
window.IslandMore=A=>{
const {$,stage,still,ISLAND,R,sm,lerp}=A, TAU=Math.PI*2, X=ISLAND.extra;
const LC=$('lights'), l=LC.getContext('2d'), FC=$('sparks'), f=FC.getContext('2d'); let lq=1, fq=1;
function resize(){lq=Math.min(A.dpr,1.75);fq=Math.min(A.dpr,1.25);LC.width=Math.round(A.W*lq);LC.height=Math.round(A.H*lq);FC.width=Math.round(A.W*fq);FC.height=Math.round(A.H*fq)}
const sizes=new ResizeObserver(resize);sizes.observe(stage);resize();
const make=(w,h,fn)=>{const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);return c};
/* ---------- light itself ---------- */
const glowOf=(r,g,b,core=1)=>make(128,128,(c,w)=>{const q=c.createRadialGradient(64,64,0,64,64,64);q.addColorStop(0,`rgba(255,255,255,${.95*core})`);q.addColorStop(.07,`rgba(${r+40>255?255:r+40},${g+40>255?255:g+40},${b+40>255?255:b+40},${.85*core})`);q.addColorStop(.22,`rgba(${r},${g},${b},.36)`);q.addColorStop(.5,`rgba(${r},${g},${b},.11)`);q.addColorStop(1,`rgba(${r},${g},${b},0)`);c.fillStyle=q;c.fillRect(0,0,w,w)});
const soft=(r,g,b)=>make(128,128,(c,w)=>{const q=c.createRadialGradient(64,64,0,64,64,64);q.addColorStop(0,`rgba(${r},${g},${b},1)`);q.addColorStop(.4,`rgba(${r},${g},${b},.46)`);q.addColorStop(.75,`rgba(${r},${g},${b},.10)`);q.addColorStop(1,`rgba(${r},${g},${b},0)`);c.fillStyle=q;c.fillRect(0,0,w,w)});
const WARM=glowOf(255,176,72), POOL=soft(255,178,84), CORE=glowOf(255,226,160), SILVER=glowOf(188,212,255), HALO=soft(255,150,58);
/* a paper lantern, lit from below */
const LANTERN=make(96,128,(c,w,h)=>{
  const body=()=>{c.beginPath();c.moveTo(25,20);c.bezierCurveTo(9,34,7,78,24,106);c.lineTo(72,106);c.bezierCurveTo(89,78,87,34,71,20);c.closePath()};
  body();let g=c.createLinearGradient(0,16,0,108);g.addColorStop(0,'#d8672a');g.addColorStop(.35,'#f08a34');g.addColorStop(.72,'#ffc264');g.addColorStop(1,'#fff0b4');c.fillStyle=g;c.fill();
  c.save();body();c.clip();g=c.createRadialGradient(48,98,2,48,92,62);g.addColorStop(0,'rgba(255,255,236,.98)');g.addColorStop(.35,'rgba(255,232,150,.62)');g.addColorStop(1,'rgba(255,170,70,0)');c.fillStyle=g;c.fillRect(0,0,w,h);g=c.createLinearGradient(8,0,88,0);g.addColorStop(0,'rgba(120,34,6,.42)');g.addColorStop(.28,'rgba(120,34,6,0)');g.addColorStop(.72,'rgba(120,34,6,0)');g.addColorStop(1,'rgba(120,34,6,.42)');c.fillStyle=g;c.fillRect(0,0,w,h);
  c.strokeStyle='rgba(138,52,12,.34)';c.lineWidth=1.6;for(let i=1;i<7;i++){const y=20+i*12.300;c.beginPath();c.moveTo(4,y);c.quadraticCurveTo(48,y+7,92,y);c.stroke()}c.restore();
  c.fillStyle='#7a3a18';c.fillRect(24,16,48,5);c.fillRect(23,105,50,4.500)});
const dot=(c,im,x,y,s,a)=>{if(a<=.004||x<-s||y<-s||x>A.W+s||y>A.H+s)return;c.globalAlpha=Math.min(1,a);c.drawImage(im,x-s/2,y-s/2,s,s)};
let now=0;const isle=()=>A.scene==='island';

/* ---------- your own island: a lamp for every place you have read something from ---------- */
const kin={};                                                                     // when each one was lit, for its moment
function kindle(due){const n=A.glow(),all=A.READ.length,few=due.length<4;due.forEach((p,i)=>{kin[p.id]=(now||1)+i*(few?900:110)});A.snd.chime();
  A.tell(n===all?'That was the last one. The whole island is alight.':due.length===1?`${due[0].title||'The Book Store'} is lit. ${n} of ${all}.`:`${n} of ${all} places are lit: the ones you’ve read from.`,5200);if(n===all)party=now+600+due.length*110}
let party=0;
function lamps(c,t,S){
  const n=A.night,day=1-n;for(const p of A.READ){if(!A.lit.has(p.id))continue;const age=(t-(kin[p.id]||-1e6))/1000;if(age<0)continue;const q=p.hot,h=A.toScreen(q),a=A.toScreen(p.at),r=Math.max(34,q[3]*S*1.15),fl=still?1:.93+.05*Math.sin(t*.0061+q[0]*40)+.03*Math.sin(t*.0137+q[1]*60),k=sm(0,1.1,age),pop=age<2.4?Math.sin(Math.min(1,age/2.4)*Math.PI)*.9:0;
    dot(c,POOL,h[0],h[1]+r*.10,r*2.5,(lerp(.13,.40,n)+pop*.55)*k*fl);dot(c,WARM,a[0],a[1],(18+S*.011)*(1+pop),(lerp(.55,.95,n))*k*fl);
    if(age<1.9){const u=age/1.9;c.globalAlpha=(1-u)*.8;c.strokeStyle='#ffd98a';c.lineWidth=2.2*(1-u)+.4;c.beginPath();c.ellipse(h[0],h[1],r*.5+r*1.3*u,(r*.5+r*1.3*u)*.62,0,0,TAU);c.stroke()}}
  if(A.lit.size&&A.READ.every(p=>A.lit.has(p.id)))for(const m of motes){const g=(t*.00002*m.v+m.p)%1,a=Math.sin(g*Math.PI)*(.35+.65*Math.abs(Math.sin(t*.0012*m.v+m.p*50))),s=A.toScreen([m.x+.012*Math.sin(t*.0003*m.v+m.p*20),m.y+.10*g,182]);dot(c,WARM,s[0],s[1],6+S*.006*m.s,a*lerp(.55,.95,n))}}
const motes=Array.from({length:90},()=>{const p=A.READ[Math.floor(Math.random()*A.READ.length)];return{x:p.hot[0]+R(-1,1)*p.hot[3]*.8,y:p.hot[1]+R(-.6,.9)*p.hot[4],p:Math.random(),v:R(.6,1.5),s:R(.5,1.2)}});

/* ---------- a lantern for every story opened since yesterday ----------
   At most four float over one place, so that the quiet places can still be seen; the card gives the real number. */
const crowd=[];const places=A.READ.filter(p=>!p.town);let want={},nextGuest=0;
function arrive(p,t,was){const q=p.hot,s=Math.random()<.5?-1:1;crowd.push({p,x:s*R(.30,.95)*q[3]/A.SC.island.asp,y:R(-.1,.75)*q[4]+.022,ph:R(0,TAU),z:R(.85,1.15),in:was?t-9e3:t,out:0})}
let met=false;function reads(){want={};for(const p of places)want[p.id]=Math.min(4,p.today||0);const first=!met&&places.some(p=>want[p.id]);if(first)met=true;if(first)for(const p of places)for(let i=0;i<want[p.id];i++)arrive(p,now,1)}
function readers(t){if(t>nextGuest){nextGuest=t+R(1500,5e3);const on=p=>crowd.filter(c=>c.p===p&&!c.out),due=places.filter(p=>on(p).length<want[p.id]),over=places.filter(p=>on(p).length>(want[p.id]||0));
    if(due.length)arrive(due[Math.floor(Math.random()*due.length)],t);else if(over.length)on(over[0])[0].out=t}
  for(let i=crowd.length;i--;)if(crowd[i].out&&t-crowd[i].out>7e3)crowd.splice(i,1)}
function lanterns(c,t,S){const n=A.night;for(const g of crowd){const q=g.p.hot,up=sm(0,6.5,(t-g.in)/1000),go=g.out?(t-g.out)/7e3:0,a=sm(0,1.2,(t-g.in)/1000)*(1-sm(.45,1,go));if(a<=0)continue;const b=still?0:1,o=A.toScreen([q[0]+g.x+b*.0028*Math.sin(t*.00031+g.ph*2),q[1]+g.y-.045*(1-up)+.13*go*go+b*.0040*Math.sin(t*.00052+g.ph),q[2]]),h=Math.min(46,Math.max(11,S*.0150))*g.z,w=h*.75;if(o[0]<-60||o[0]>A.W+60||o[1]<-60||o[1]>A.H+60)continue;
    c.globalCompositeOperation='lighter';dot(c,HALO,o[0],o[1]+h*.12,h*lerp(2.4,4.6,n),lerp(.20,.62,n)*a*(still?1:.92+.08*Math.sin(t*.009+g.ph*9)));c.globalCompositeOperation='source-over';c.globalAlpha=a*lerp(.97,1,n);const tilt=b*.07*Math.sin(t*.00043+g.ph*3);c.save();c.translate(o[0],o[1]);c.rotate(tilt);c.drawImage(LANTERN,-w/2,-h/2,w,h);c.restore()}}

/* ---------- Christmas: strings of lights along the harbour, the village, the big top, Home and the ship ---------- */
const BULB=[glowOf(255,92,66),glowOf(255,196,84),glowOf(98,226,130),glowOf(188,132,255),glowOf(255,214,150)];
const strings=(X.bulbs||[]).map((P,j)=>{const out=[];for(let i=0;i<P.length-1;i++){const a=P[i],b=P[i+1],d=Math.hypot((b[0]-a[0])*1.6,b[1]-a[1]),n=Math.max(2,Math.round(d/.0062));for(let k=0;k<n;k++){const u=k/n;out.push([lerp(a[0],b[0],u),lerp(a[1],b[1],u)-.16*d*4*u*(1-u),lerp(a[2],b[2],u),(out.length+j)%5,Math.random()*TAU])}}return out});
let xm=0;
function bulbs(c,t,S){if(xm<.01)return;const n=A.night,s=Math.max(11,S*.0185);for(const L of strings)for(const b of L){const o=A.toScreen(b);dot(c,BULB[b[3]],o[0],o[1],s*(1+.12*Math.sin(b[4])),xm*lerp(.85,1,n)*(still?.9:.76+.24*Math.sin(t*.0021+b[4])))}
  const h=Math.min(40,Math.max(9,S*.0125)),q=strings[0]||[];for(let i=2;i<q.length;i+=3){const b=q[i],o=A.toScreen(b),sw=still?0:Math.sin(t*.0012+i)*.06;dot(c,HALO,o[0],o[1]+h*.5,h*lerp(2.2,3.6,n),xm*lerp(.25,.62,n));c.globalCompositeOperation='source-over';c.globalAlpha=xm;c.save();c.translate(o[0],o[1]);c.rotate(sw);c.drawImage(LANTERN,-h*.36,0,h*.72,h*.96);c.restore();c.globalCompositeOperation='lighter'}}

/* ---------- the sky at night: the Quill, a constellation that gains a star with every winner ----------
   Points run from -1 to 1 across the drawing. The nib is kept for Fifty to One. */
const Q={nib:[-.93,-.80],a:[-.56,-.44],b:[-.20,-.10],c:[.15,.22],d:[.48,.53],tip:[.86,.90],u1:[-.18,.22],u2:[.12,.60],u3:[.47,.88],l1:[.18,-.10],l2:[.52,.16],l3:[.82,.52]};
const LINES=[['nib','a'],['a','b'],['b','c'],['c','d'],['d','tip'],['b','u1'],['u1','u2'],['u2','u3'],['u3','tip'],['b','l1'],['l1','l2'],['l2','l3'],['l3','tip']];
/* what a star says depends on the day: until its winner is known, and after */
const NAMED=(ISLAND.stars||[]).map(n=>({...n,...(n.won?{lit:1,next:0,...n.gold}:(n.states||[]).find(s=>!s.until||Date.now()<s.until)||{})}));let up=0,wantSky=false;const box=$('names'),tags=NAMED.map(n=>{const b=document.createElement('button');b.className='star';b.textContent=n.name;const e=document.createElement('em');e.textContent=n.sub;b.append(e);b.onclick=()=>A.show(n.title,n.line,n.href,n.cta,()=>{$('card').classList.remove('on')});box.append(b);return{b,n}});
const field=Array.from({length:230},()=>({x:R(-1.7,1.7),y:R(-1.25,1.75),m:Math.pow(Math.random(),3.2),p:R(0,TAU),v:R(.6,2.2)}));let shoot=null,nextShoot=0;
function sky(on){wantSky=on;if(on){nextShoot=now+3500;shells.length=0;for(const p of show)p.T=Math.min(p.T,now-p.t+320)}}      // no sparks left hanging among the stars
const starAt=(p,S)=>{const k=Math.min(A.W*.40,A.H*.285,430),cy=A.H*.36,base=-.545-.3*(A.H/S);return[A.W/2+p[0]*k+(.5-A.cam.x)*A.SC.island.asp*S,cy-p[1]*k*.86+(base-A.cam.y)*S]};
function glint(c,x,y,s,a,tint){c.globalCompositeOperation='lighter';dot(c,tint||SILVER,x,y,s*5.5,a*.75);c.globalAlpha=Math.min(1,a);c.fillStyle='#fff';for(const[w,h]of[[s*3.1,s*.16],[s*.16,s*3.1]]){c.beginPath();c.moveTo(x-w/2,y);c.quadraticCurveTo(x,y,x,y-h/2);c.quadraticCurveTo(x,y,x+w/2,y);c.quadraticCurveTo(x,y,x,y+h/2);c.quadraticCurveTo(x,y,x-w/2,y);c.fill()}c.beginPath();c.arc(x,y,s*.30,0,TAU);c.fill();c.globalCompositeOperation='source-over'}
function heavens(c,t,S){
  const n=sm(.5,.95,A.night);up+=((wantSky?1:0)-up)*.07;const a=up*n;if(a<.01){tags.forEach(q=>{q.b.style.opacity=0});return}
  c.globalCompositeOperation='lighter';for(const s of field){const o=starAt([s.x,s.y],S),tw=still?.8:.62+.38*Math.sin(t*.001*s.v+s.p);if(o[1]<A.H*.80)dot(c,SILVER,o[0],o[1],3+15*s.m,a*(.22+.75*s.m)*tw)}c.globalCompositeOperation='source-over';
  /* the feather itself, no more than a breath of light */
  {const V=['b','u1','u2','u3','tip','l3','l2','l1'].map(k=>starAt(Q[k],S)),p=starAt(Q.b,S),q=starAt(Q.tip,S),g=c.createLinearGradient(p[0],p[1],q[0],q[1]);g.addColorStop(0,'rgba(170,190,255,.03)');g.addColorStop(1,'rgba(170,190,255,.15)');c.globalAlpha=a;c.fillStyle=g;c.beginPath();c.moveTo(...V[0]);for(let i=0;i<V.length;i++){const m=V[i],o=V[(i+1)%V.length];c.quadraticCurveTo(m[0],m[1],(m[0]+o[0])/2,(m[1]+o[1])/2)}c.closePath();c.fill()}
  c.strokeStyle='#cfd8ff';for(const[i,j]of LINES){const p=starAt(Q[i],S),q=starAt(Q[j],S),on=NAMED.some(z=>z.at===i&&z.lit)&&NAMED.some(z=>z.at===j&&(z.lit||z.next));c.globalAlpha=a*(on?.85:.50);c.lineWidth=on?1.4:1.1;c.setLineDash(on?[]:[1.500,5]);c.lineCap='round';c.beginPath();c.moveTo(lerp(p[0],q[0],.10),lerp(p[1],q[1],.10));c.lineTo(lerp(p[0],q[0],.90),lerp(p[1],q[1],.90));c.stroke()}c.setLineDash([]);
  for(const k in Q){const o=starAt(Q[k],S),z=NAMED.find(v=>v.at===k);if(!z){c.globalCompositeOperation='lighter';dot(c,SILVER,o[0],o[1],17,a*.85);c.globalCompositeOperation='source-over';continue}
    if(z.lit)glint(c,o[0],o[1],9,a*(still?1:.86+.14*Math.sin(t*.0017)),CORE);else{const u=still?.5:(t*.00042+(z.at==='nib'?.5:0))%1;c.globalAlpha=a*(1-u)*.85;c.strokeStyle=z.at==='nib'?'#ffe09a':'#dfe7ff';c.lineWidth=1.3;c.beginPath();c.arc(o[0],o[1],4+15*u,0,TAU);c.stroke();c.globalAlpha=a*.9;c.beginPath();c.arc(o[0],o[1],3.4,0,TAU);c.stroke()}}
  if(!still&&a>.6){if(!shoot&&t>nextShoot){shoot={x:R(.15,.75)*A.W,y:R(.05,.30)*A.H,d:R(.28,.55),t};nextShoot=t+R(7e3,16e3)}if(shoot){const u=(t-shoot.t)/900;if(u>1)shoot=null;else{const L=A.W*.26,x=shoot.x+L*u*1.5,y=shoot.y+L*u*1.5*shoot.d,g=c.createLinearGradient(x,y,x-L*.5,y-L*.5*shoot.d);g.addColorStop(0,'rgba(255,255,255,.95)');g.addColorStop(1,'rgba(190,210,255,0)');c.globalAlpha=a*Math.sin(u*Math.PI);c.strokeStyle=g;c.lineWidth=1.8;c.beginPath();c.moveTo(x,y);c.lineTo(x-L*.5,y-L*.5*shoot.d);c.stroke()}}}
  for(const{b,n:z}of tags){const o=starAt(Q[z.at],S),w=b.offsetWidth,h=b.offsetHeight,left=z.side==='left';let x=left?o[0]-w-9:o[0]+9,y=o[1]-16;if(z.side==='below'){x=o[0]-14;y=o[1]+12}x=Math.max(6,Math.min(A.W-w-6,x));b.style.opacity=a>.5?(a-.5)*2:0;b.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`}}

/* ---------- fireworks ---------- */
const show=[], shells=[];let nextShell=0,count=0,lastWord=0;
const TINT={gold:[255,186,72],white:[255,240,214],violet:[164,88,255],rose:[255,78,132],blue:[84,158,255],green:[34,214,92],red:[255,70,48],mint:[150,255,180]}, SPR={};for(const k in TINT){const[r,g,b]=TINT[k],u=v=>Math.round(v+(255-v)*.55);SPR[k]=make(96,96,(c,w)=>{const q=c.createRadialGradient(48,48,0,48,48,48);q.addColorStop(0,'rgba(255,255,255,.98)');q.addColorStop(.08,`rgba(${u(r)},${u(g)},${u(b)},.95)`);q.addColorStop(.17,`rgba(${r},${g},${b},.85)`);q.addColorStop(.36,`rgba(${r},${g},${b},.26)`);q.addColorStop(1,`rgba(${r},${g},${b},0)`);c.fillStyle=q;c.fillRect(0,0,w,w)})}
const unit=()=>Math.min(A.W,A.H*1.05)/900;
function shell(x,y,kind,tint,o={}){shells.push({x,y,y0:Math.min(A.H*.80,y+A.H*.42),x0:x+R(-26,26),t:now+(o.wait||0),T:o.T||R(760,980),kind,tint,o})}
function bang(s){const u=unit()*(s.o.k||1),c=TINT[s.tint[0]],N=s.kind==='willow'?96:s.kind==='ring'?54:104;A.flashUp(c.map(v=>v/255*(s.o.k||1)*.34));A.snd.boom(s.o.soft?.5:1,(s.x/A.W-.5)*1.2);
  if(s.kind==='word'){for(const[px,py]of s.o.pts){show.push({x:s.x,y:s.y,tx:s.x+px*s.o.w,ty:s.y+py*s.o.w,w:1,t:now,T:R(2700,3600),s:SPR[s.tint[Math.random()<.75?0:1]],z:R(15,21)*Math.max(.74,unit()),p:R(0,TAU)})}return}
  const v=(s.kind==='willow'?400:s.kind==='ring'?520:560)*u;for(let i=0;i<N;i++){let a,b;if(s.kind==='ring'){a=TAU*i/N;b=0}else{const z=1-2*(i+.5)/N;a=i*2.39996;b=Math.asin(z)}const e=R(.90,1.06);let dx=Math.cos(a)*Math.cos(b),dy=Math.sin(b);if(s.kind==='ring'){dx=Math.cos(a);dy=Math.sin(a)*.42;const t=s.o.tilt;[dx,dy]=[dx*Math.cos(t)-dy*Math.sin(t),dx*Math.sin(t)+dy*Math.cos(t)]}show.push({x:s.x,y:s.y,vx:dx*v*e,vy:dy*v*e-26*u,g:(s.kind==='willow'?120:84)*u,k:s.kind==='willow'?1.5:2.2,t:now,T:s.kind==='willow'?R(2500,3400):R(1400,2100),s:SPR[s.tint[i%s.tint.length]],z:(s.kind==='willow'?17:25)*Math.max(.66,u),tw:Math.random()<.3,p:R(0,TAU)})}
  if(s.kind==='double')for(let i=0;i<34;i++){const a=i*2.39996,b=Math.asin(1-2*(i+.5)/34);show.push({x:s.x,y:s.y,vx:Math.cos(a)*Math.cos(b)*v*.48,vy:Math.sin(b)*v*.48-26*u,g:84*u,k:2.2,t:now,T:R(1300,1800),s:SPR[s.tint[1]],z:22*Math.max(.66,u),p:0})}}
/* a word written in sparks */
const WORDS={};function word(txt){if(WORDS[txt])return WORDS[txt];const c=document.createElement('canvas');c.width=420;c.height=150;const q=c.getContext('2d',{willReadFrequently:true});q.fillStyle='#fff';q.font='600 128px Cinzel,serif';q.textAlign='center';q.textBaseline='middle';q.fillText(txt,210,80);const d=q.getImageData(0,0,420,150).data,P=[];for(let y=0;y<150;y+=8)for(let x=0;x<420;x+=8)if(d[(y*420+x)*4+3]>120)P.push([(x-210+R(-1.2,1.2))/420,(y-75+R(-1.2,1.2))/420]);return WORDS[txt]=P}
/* the year, or the day, written across the sky */
function salute(){const k=A.calendar().fire,W=A.W;lastWord=now;nextShell=now+4200;shell(W*.5,A.H*(W>760?.24:.25),'word',k==='nigeria'?['white','mint']:['gold','white'],{pts:word(k==='nigeria'?'1 OCT':String(new Date(Date.now()+12*36e5).getFullYear())),w:Math.min(W*.86,620)})}
function fire(t,dt){
  const on=A.calendar().fire&&A.night>.5&&isle()&&!still&&!A.heavens&&!document.hidden;
  if(on&&t>nextShell){const W=A.W,H=A.H,k=A.calendar().fire;count++;const wide=W>760;
    if(k==='nigeria'&&count%5===2){const g=Math.min(W*.27,300),y=H*.27;[['green',-1],['white',0],['green',1]].forEach(([q,i])=>shell(W*.5+i*g,y,'peony',[q,q==='white'?'white':'mint'],{k:W<700?.74:.92,wait:0}));nextShell=t+3600}
    else if(t-lastWord>19e3&&count>2)salute()
    else{const T=k==='nigeria'?[['green','white'],['white','green'],['mint','green'],['green','mint']]:[['gold','white'],['violet','gold'],['rose','white'],['blue','white'],['gold','rose'],['violet','rose']],kind=['peony','willow','ring','double','peony','double'][Math.floor(Math.random()*6)];shell(R(.12,.88)*W,R(.13,.40)*H,kind,kind==='willow'&&k!=='nigeria'?['gold','white']:T[Math.floor(Math.random()*T.length)],{k:R(.72,1.12),tilt:R(-.7,.7)});nextShell=t+(Math.random()<.28?R(180,420):R(900,2100))}}
  if(!shells.length&&!show.length){if(FC.dirty){f.setTransform(1,0,0,1,0,0);f.clearRect(0,0,FC.width,FC.height);FC.dirty=false}return}
  FC.dirty=true;f.setTransform(fq,0,0,fq,0,0);f.globalCompositeOperation='destination-out';f.globalAlpha=1;f.fillStyle=`rgba(0,0,0,${A.flying?.45:1-Math.exp(-dt/150)})`;f.fillRect(0,0,A.W,A.H);f.globalCompositeOperation='lighter';const d=dt/1000;
  for(let i=shells.length;i--;){const s=shells[i],u=(t-s.t)/s.T;if(u<0)continue;if(!s.sung){s.sung=1;A.snd.whistle((s.x/A.W-.5)*1.2)}if(u>=1){shells.splice(i,1);bang(s);continue}const e=1-Math.pow(1-u,2.1),x=lerp(s.x0,s.x,e),y=lerp(s.y0,s.y,e);dot(f,SPR.gold,x,y,17*Math.max(.66,unit()),.9*(1-u*.5))}
  for(let i=show.length;i--;){const p=show[i],u=(t-p.t)/p.T;if(u>=1){show.splice(i,1);continue}
    if(p.w){const e=1-Math.pow(1-Math.min(1,u*3.4),3),x=lerp(p.x,p.tx,e),y=lerp(p.y,p.ty,e)+(u>.62?Math.pow((u-.62)/.38,2)*A.H*.055:0);dot(f,p.s,x,y,p.z*(1+.25*Math.sin(t*.02+p.p)),(u<.62?1:1-(u-.62)/.38)*.85);continue}
    const q=Math.exp(-p.k*d);p.vx*=q;p.vy=p.vy*q+p.g*d;p.x+=p.vx*d;p.y+=p.vy*d;const a=Math.pow(1-u,1.35)*(p.tw&&u>.45?.35+.65*Math.abs(Math.sin(t*.03+p.p)):1);dot(f,p.s,p.x,p.y,p.z*(1-.45*u),a)}
  f.globalCompositeOperation='source-over'}

/* ---------- each frame ---------- */
function draw(t,dt){now=t;readers(t);const c=l;c.setTransform(lq,0,0,lq,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';c.clearRect(0,0,A.W,A.H);xm+=((A.calendar().xm?1:0)-xm)*Math.min(1,dt/900);
  if(isle()){const S=A.size();sheet(c,t,S);heavens(c,t,S)}fire(t,dt);if(party&&t>party){party=0;A.snd.chime(1)}}
function sheet(c,t,S){c.globalCompositeOperation='lighter';lamps(c,t,S);bulbs(c,t,S);lanterns(c,t,S);c.globalCompositeOperation='source-over';c.globalAlpha=1}
/* the same lights, on a postcard */
function over(g,w,h,o){if(!isle())return;const S=A.size();g.save();sheet(g,now,S);if(A.heavens)heavens(g,now,S);g.restore();if(shells.length||show.length){g.save();g.globalCompositeOperation='lighter';const k=S/o.S,x=(o.c.x-A.cam.x)*A.SC.island.asp*S+w/2,y=(o.c.y-A.cam.y)*S+h/2;g.drawImage(FC,x-o.W*k/2,y-o.H*k/2,o.W*k,o.H*k);g.restore()}}

/* ---------- postcards ---------- */
const MARK=new Path2D(ISLAND.mark||'');let url='';
async function card(){
  const tall=A.W/A.H<1,w=tall?1200:1620,h=tall?1500:1180,m=44,foot=tall?206:176,pw=w-2*m,ph=h-m-foot,pic=await A.shoot(pw,ph),c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d'),d=new Date();
  g.fillStyle='#f8f1e3';g.fillRect(0,0,w,h);g.drawImage(pic,m,m);g.strokeStyle='rgba(29,18,48,.20)';g.lineWidth=2;g.strokeRect(m+1,m+1,pw-2,ph-2);
  const y=m+ph,day=d.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'}),sky={dawn:'Sunrise',day:'By day',dusk:'Sunset',night:'Night'}[A.sky],wx={rain:' in the rain',snow:' in the snow',dust:' in the harmattan'}[A.wx]||'',at=A.open&&(A.open.title||A.open.t&&A.open.t.length<32&&A.open.t);
  g.textBaseline='alphabetic';g.fillStyle='#2a1356';g.textAlign='left';g.font='600 62px Cinzel,serif';let nm=at||(A.scene==='town'?'The Book Store':'Calvary Scribblings');const room=tall?w-2*m-4:w-2*m-470;if(g.measureText(nm).width>room)g.font=`600 ${Math.floor(62*room/g.measureText(nm).width)}px Cinzel,serif`;g.fillText(nm,m+2,y+92);g.fillStyle='#4a3a66';g.font='italic 600 38px "Cormorant Garamond",serif';g.fillText(`${at?'Calvary Scribblings. ':''}${sky}${wx}, ${day}`,m+4,y+146);
  g.textAlign='right';g.fillStyle='#4a3a66';g.font='600 32px "Cormorant Garamond",serif';if(tall){g.textAlign='left';g.fillText('calvaryscribblings.co.uk',m+4,y+188)}else{g.fillText('calvaryscribblings.co.uk',w-m-4,y+146);g.font='italic 600 38px "Cormorant Garamond",serif';g.fillText('Wish you were here',w-m-4,y+92)}
  /* the stamp, and the postmark over its edge */
  const sw=150,sh=184,sx=w-m-34-sw,sy=m+34,r=7;g.save();g.shadowColor='rgba(6,3,20,.45)';g.shadowBlur=16;g.shadowOffsetY=5;g.fillStyle='#f8f1e3';g.beginPath();const nx=10,ny=12;g.moveTo(sx,sy);for(let i=0;i<nx;i++)g.arc(sx+sw*(i+.5)/nx,sy,r*.8,Math.PI,0,true);g.lineTo(sx+sw,sy);for(let i=0;i<ny;i++)g.arc(sx+sw,sy+sh*(i+.5)/ny,r*.8,-Math.PI/2,Math.PI/2,true);g.lineTo(sx+sw,sy+sh);for(let i=nx;i--;)g.arc(sx+sw*(i+.5)/nx,sy+sh,r*.8,0,Math.PI,true);g.lineTo(sx,sy+sh);for(let i=ny;i--;)g.arc(sx,sy+sh*(i+.5)/ny,r*.8,Math.PI/2,-Math.PI/2,true);g.closePath();g.fill();g.restore();
  g.fillStyle='#3c1a73';g.fillRect(sx+14,sy+14,sw-28,sh-28);g.strokeStyle='#d9b65a';g.lineWidth=1.6;g.strokeRect(sx+19,sy+19,sw-38,sh-38);g.save();g.translate(sx+sw/2,sy+sh*.43);g.scale(84,84);g.fillStyle='#f0d588';g.fill(MARK);g.restore();g.fillStyle='#f0d588';g.textAlign='center';g.font='600 14.5px Cinzel,serif';g.fillText('THE ISLAND',sx+sw/2,sy+sh-31);
  const px=sx-34,py=sy+118,pr=74;g.save();g.globalAlpha=.80;g.strokeStyle=g.fillStyle=A.night>.5?'rgba(247,240,226,.92)':'rgba(24,13,52,.88)';g.lineWidth=2.6;g.beginPath();g.arc(px,py,pr,0,TAU);g.stroke();g.lineWidth=1.4;g.beginPath();g.arc(px,py,pr-22,0,TAU);g.stroke();g.font='600 13.5px Cinzel,serif';g.textBaseline='middle';const arc=(s,a0,a1,rr,flip)=>{const n=s.length;for(let i=0;i<n;i++){const a=a0+(a1-a0)*(n===1?.5:i/(n-1));g.save();g.translate(px+rr*Math.cos(a),py+rr*Math.sin(a));g.rotate(a+(flip?-Math.PI/2:Math.PI/2));g.fillText(s[i],0,0);g.restore()}};arc('CALVARY SCRIBBLINGS',-Math.PI*1.06,Math.PI*.06,pr-11);arc('BY SEA',Math.PI*.64,Math.PI*.36,pr-11,true);g.font='600 21px Cinzel,serif';g.fillText(d.toLocaleDateString('en-GB',{day:'numeric',month:'short'}).toUpperCase(),px,py-11);g.fillText(d.getFullYear(),px,py+14);
  g.lineWidth=2.4;for(let i=0;i<4;i++){g.beginPath();for(let q=0;q<=40;q++){const x=px-pr-8-q*3.6,yy=py-30+i*19+5*Math.sin(q*.52);q?g.lineTo(x,yy):g.moveTo(x,yy)}g.stroke()}g.restore();return c}
function post(on=true){const b=$('post');if(!on){b.classList.remove('on');$('snap').focus();return}
  $('flash').classList.remove('on');void $('flash').offsetWidth;if(!still)$('flash').classList.add('on');A.snd.click();if(post.busy)return;post.busy=true;card().then(show_).catch(e=>{console.warn(e);A.tell('That one didn’t come out. Try once more.')}).finally(()=>{post.busy=false})}
function show_(c){const b=$('post');c.toBlob(B=>{if(!B)return;if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(B);const name='Calvary Scribblings postcard.jpg',file=new File([B],name,{type:'image/jpeg'});b.textContent='';const m=document.createElement('img');m.src=url;m.alt='A postcard of '+(A.scene==='town'?'the Book Store':'the island')+' as it looks now';const row=document.createElement('div'),note=document.createElement('p'),framed=window.top!==window,touch=matchMedia('(pointer:coarse)').matches,hold=()=>{note.textContent=touch?'Press and hold the picture to save it or send it.':'Right-click the picture to save it.'};
    const btn=(t,cl,fn)=>{const q=document.createElement('button');q.textContent=t;if(cl)q.className=cl;q.onclick=fn;row.append(q);return q};let can=false;try{can=!framed&&navigator.canShare?.({files:[file]})}catch{}
    if(can)btn('Send it','go',async()=>{try{await navigator.share({files:[file],text:'Greetings from Calvary Scribblings. https://calvaryscribblings.co.uk'})}catch(e){if(e.name!=='AbortError')hold()}});
    if(!framed){const q=document.createElement('a');q.textContent='Save it';q.href=url;q.download=name;if(!can)q.className='go';row.append(q)}else hold();
    btn('Back to the island','',()=>post(false));b.append(m,row,note);b.onclick=e=>{if(e.target===b)post(false)};b.classList.add('on');row.querySelector('button,a').focus({preventScroll:true})},'image/jpeg',.92)}

document.fonts?.load('600 128px Cinzel').catch(()=>{});      // for the year written in sparks, and for the postcards
function stop(){sizes.disconnect();if(url)URL.revokeObjectURL(url)}
return{draw,over,kindle,reads,sky,post,card,crowd,stop}};
