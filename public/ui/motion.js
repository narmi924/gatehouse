// Omit time to play; pass time (milliseconds) for a paused, deterministic frame.
// Returned animations also support currentTime; superseded animations are cancelled.
const active = new WeakMap();
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function animate(el, frames, duration, time, easing = 'linear') {
  active.get(el)?.cancel();
  const a = el.animate(frames, { duration, easing, fill: 'both' });
  active.set(el, a);
  if (reduced() || time !== undefined) { a.pause(); a.currentTime = reduced() ? duration : Math.max(0, Math.min(duration, time)); }
  return a;
}
export function pop(el, time) { return animate(el, [{transform:'scale(0)'},{transform:'scale(1.15)',offset:.7},{transform:'scale(1)'}],250,time); }
export function slideAway(el, dir = 'left', time) {
  const s = dir === 'left' ? -1 : 1;
  return animate(el,[{transform:'translateX(0) rotate(0deg)',opacity:1},{transform:`translateX(${s*110}%) rotate(${s*4}deg)`,opacity:0}],320,time,'ease-out');
}
export function slideIn(el, time) { return animate(el,[{transform:'translateX(40%)',opacity:0},{transform:'translateX(0)',opacity:1}],260,time,'ease-out'); }
export function barrier(el, state, time) {
  el.style.transformOrigin = 'left center'; el.style.transformBox = 'fill-box';
  const angles = state === 'shake' ? [0,-3,3,-3,3,0] : state === 'up' ? [0,-80] : [-80,0];
  return animate(el,angles.map(v=>({transform:`rotate(${v}deg)`})),300,time,'ease-in-out');
}
export function lamp(el, tone, time) {
  const color = `var(--${tone})`;
  el.style.color = color;
  // A SVG lamp can expose [data-halo] and [data-bulb]; an HTML lamp uses background.
  const bulb = el.querySelector('[data-bulb]') || el;
  if (bulb instanceof SVGElement) bulb.style.fill = color; else bulb.style.backgroundColor = color;
  const halo = el.querySelector('[data-halo]') || el;
  if (halo instanceof SVGElement) halo.style.fill = color;
  return animate(halo,[{opacity:0},{opacity:.28,offset:.5},{opacity:halo===el?1:0}],200,time);
}
export function flip(el, from, to, time) {
  el.getAnimations({subtree:true}).forEach(a=>a.cancel());
  el.replaceChildren(); el.classList.add('gh-flip'); el.setAttribute('aria-label',String(to));
  const target=String(to), start=String(from).padStart(target.length,'0'), animations=[];
  let rank=0;
  for(let i=target.length-1;i>=0;i--) {
    const digit=document.createElement('span'); digit.setAttribute('aria-hidden','true');
    if(!/\d/.test(target[i])) { digit.className='gh-flip-literal';digit.textContent=target[i];el.prepend(digit);continue; }
    digit.className='gh-digit'; const track=document.createElement('span');track.className='gh-digit-track';
    for(let n=0;n<20;n++){const v=document.createElement('span');v.textContent=n%10;track.append(v);}
    digit.append(track);el.prepend(digit);
    const a=Number(start[i])||0,b=Number(target[i]); const end=b<a?b+10:b;
    const delay=Math.min(rank++*35,180), offset=delay/400;
    const frames=[{transform:`translateY(${-a}em)`,offset:0}];
    if(offset) frames.push({transform:`translateY(${-a}em)`,offset});
    frames.push({transform:`translateY(${-end}em)`,offset:1});
    animations.push(animate(track,frames,400,time,'ease-out'));
  }
  return animations;
}
const trails=new WeakMap(); let maskId=0;
// t is normalized progress 0..1, not wall time; callers map their timeline to it.
export function trail(pathEl,t) {
  let reveal=trails.get(pathEl);
  if(!reveal){
    const ns='http://www.w3.org/2000/svg',svg=pathEl.ownerSVGElement;
    let defs=svg.querySelector('defs');if(!defs){defs=document.createElementNS(ns,'defs');svg.prepend(defs);}
    const mask=document.createElementNS(ns,'mask');mask.id=`gh-trail-${++maskId}`;
    mask.setAttribute('maskUnits','userSpaceOnUse');mask.setAttribute('maskContentUnits','userSpaceOnUse');
    const bounds=pathEl.getBBox(); const pad=20;
    for(const [k,v] of Object.entries({x:bounds.x-pad,y:bounds.y-pad,width:bounds.width+2*pad,height:bounds.height+2*pad}))mask.setAttribute(k,v);
    reveal=pathEl.cloneNode(false);reveal.removeAttribute('id');reveal.removeAttribute('mask');reveal.removeAttribute('transform');reveal.removeAttribute('class');reveal.removeAttribute('style');
    reveal.setAttribute('fill','none');reveal.setAttribute('stroke','white');reveal.setAttribute('stroke-width',Math.max(12,Number(pathEl.getAttribute('stroke-width'))||0));reveal.setAttribute('stroke-linecap','butt');
    mask.append(reveal);defs.append(mask);pathEl.setAttribute('mask',`url(#${mask.id})`);trails.set(pathEl,reveal);
  }
  const length=pathEl.getTotalLength(),progress=reduced()?1:Math.max(0,Math.min(1,t));
  reveal.setAttribute('d',pathEl.getAttribute('d'));reveal.setAttribute('stroke-dasharray',`${length} ${length}`);reveal.setAttribute('stroke-dashoffset',length*(1-progress));
  return reveal;
}
