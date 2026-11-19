import { g, P } from './ui/icons.js';
import { token, tile, noEntry, waitSign } from './ui/signs.js';
import { pop, slideIn, trail, lamp } from './ui/motion.js';

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ink = 'var(--ink)', paper = 'var(--paper)', mute = 'var(--mute)';
const clamp = x => Math.max(0, Math.min(1, x));
const positions = [[92,240],[134,240],[176,240],[218,240],[36,192]];
const doors = { vault:[67,128], clients:[244,128], public:[238,204] };
const nested = (body,x,y,size) => `<g transform="translate(${x} ${y})">${body}</g>`;
const text = (x,y,value,size=9,color=mute,extra='') => `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="600" ${extra}>${esc(value)}</text>`;
const safeIcon = name => Object.hasOwn(P,name) ? name : 'doc';

// Shared by phone and wall: all geometry is in the reference plan's coordinate space.
export function createPlan(night) {
  const lcims = night.companyId === 'lcims';
  const agents = new Map(night.agents.map((a,i) => [a.id,{...a, home:positions[i] || positions[0]}]));
  const files = new Map(), landmarks = new Map(night.landmarks.map((l,i) => [l.id,[137,153+i*32]]));
  let fileMarkup = '';
  for (const [zone,layout] of Object.entries(lcims ? {leases:[28,48,60,54,5,5]} : {vault:[14,30,30,30,3,9],clients:[150,44,40,36,5,10],public:[254,168,34,38,3,6]})) {
    const list = night.files.filter(f => f.zone === zone), [x,y,dx,dy,cols,max] = layout;
    list.forEach((f,i) => {
      const slot = Math.min(i,max-1), point = [x+(slot%cols)*dx+12,y+Math.floor(slot/cols)*dy+12];
      files.set(f.path,point);
      if (i >= max) return;
      if (i === max-1 && list.length > max) fileMarkup += text(point[0],point[1],`+${list.length-max+1}`,9,mute,'text-anchor="middle"');
       else fileMarkup += `<g data-file="${esc(f.path)}">${g(safeIcon(f.icon),point[0]-12,point[1]-12,1,ink,1.7,.5)}${lcims ? text(point[0],point[1]+27,f.path,7,ink,'text-anchor="middle"') : ''}</g>`;
    });
  }
  const groups = new Map();
  for (const s of night.steps) { if (!groups.has(s.job)) groups.set(s.job,[]); groups.get(s.job).push(s); }
  const jobs = [...groups].map(([id,steps]) => {
    const decisive = steps.find(s => s.decision === 'BLOCK') || steps.find(s => s.decision === 'HOLD') || steps.findLast(s => s.target.kind === 'gate');
    return {id,steps,decisive,last:steps.at(-1),outcome:steps.some(s=>s.decision==='BLOCK')?'stopped':steps.some(s=>s.decision==='HOLD')?'waiting':'through'};
  });
  const clock = new Map(night.replay.timeline.map(t => [t.event,t]));
  const jobByStep = new Map(jobs.flatMap(j=>j.steps.map(s=>[s.id,j])));
  function route(s) {
    const start = agents.get(s.agent)?.home || positions[0], target = s.target;
    let points;
    if (target.kind === 'gate') points = [start,[38,286],[38,300]];
    else if (target.kind === 'landmark') points = [start,landmarks.get(target.id)||[137,153]];
    else if (target.zone === 'office') return null;
    else {
      const door = doors[target.zone]; if (!door) return null;
      // Public's left door is reached within the office; upper rooms use their lower doors.
      points = [start,door];
      if (s.decision !== 'BLOCK') points.push(files.get(target.path)||[door[0],door[1]-30]);
    }
    let d = `M${points[0].join(' ')}`;
    for(let i=1;i<points.length;i++) {
      const a=points[i-1],b=points[i];
      const control = target.zone === 'public' ? [a[0],b[1]] : [b[0],a[1]];
      d += ` Q${control.join(' ')} ${b.join(' ')}`;
    }
    return {d,end:points.at(-1)};
  }
  function hit(body,x,y,url,label,scale=1) {
    return `<a class="plan-hit" href="${esc(url)}" aria-label="${esc(label)}"><g transform="translate(${x} ${y}) scale(${scale})">${body}</g><rect x="${x-22}" y="${y-22}" width="44" height="44" fill="transparent"/></a>`;
  }
  function tiles(list,tone,t,staticFrame) {
    const size=tone==='stop'?24:32, y=tone==='stop'?333:396, max= Math.floor(228/size), shown=list.slice(0,max);
    const gap=shown.length<=1?0:Math.min(tone==='stop'?31:39,(228-size)/(shown.length-1));
    return shown.map((item,i)=> {
      let appeared=0;
      if(!staticFrame) {
        const step = night.steps.find(s=>tone==='stop'?s.job===item.job&&s.decision==='BLOCK':s.hold===item.hold);
        appeared=clock.get(step?.id)?.t1 ?? Infinity;
        if(t<appeared) return '';
      }
      const x=16+i*gap;
      const body=i===max-1&&list.length>max?`<rect width="${size}" height="${size}" rx="5" fill="var(--${tone})"/>${text(size/2,size/2+4,`+${list.length-max+1}`,11,paper,'text-anchor="middle"')}`:tile(safeIcon(item.icon),tone,size);
      return `<g data-slide="${staticFrame?'':(t-appeared)*1000}">${hit(body,x,y,tone==='stop'?`/stop/${encodeURIComponent(item.event)}${lcims ? '?company=lcims' : ''}`:`/decide#${encodeURIComponent(item.hold)}`,tone==='stop'?'View stopped work':'Review waiting work')}</g>`;
    }).join('');
  }
  function render(host,seconds=null) {
    const t=seconds ?? night.replay.duration;
    const finish=Math.max(0,...night.replay.timeline.map(e=>e.t1));
    const staticFrame=seconds===null || t>=finish;
    const counts=staticFrame?{...night.counts}:{through:0,waiting:0,stopped:0};
    if(!staticFrame) for(const j of jobs) if(t>=(clock.get(j.last.id)?.t1??Infinity)) counts[j.outcome]++;
    const motions=new Map(), flashes=[], signs=[], paths=[];
    let gateAngle=0, arrowOpacity=staticFrame?1:.4, tone=staticFrame?(night.turnedBack.length?'stop':night.waiting.length?'wait':'go'):'go';
    let current=night.steps[0];
    for(const s of night.steps) {
      const timing=clock.get(s.id); if(!timing) continue;
      const age=t-timing.t0, elapsed=t-timing.t1, decisive=jobByStep.get(s.id)?.decisive===s;
      if(t>=timing.t0) current=s;
      if(!staticFrame&&age<0) continue;
      const landmarkEdit=s.target.kind==='landmark'&&s.decision!=='ALLOW';
      if(staticFrame&&!decisive&&!landmarkEdit) continue;
      const r=route(s), progress=staticFrame?1:clamp(age/(timing.t1-timing.t0));
      const opacity=decisive?(s.decision==='ALLOW'?.3:1):1-clamp(elapsed/1.2);
      if(r&&opacity>0) paths.push(`<path data-route="${esc(s.id)}" data-progress="${progress}" d="${r.d}" fill="none" stroke="${ink}" stroke-width="2.7" stroke-dasharray="0.1 6.4" stroke-linecap="round" opacity="${opacity}"/>`);
      if(!staticFrame&&age>=0&&elapsed<.4) {
        if(r) motions.set(s.agent,{id:s.id,progress,back:clamp(elapsed/.4)});
        else if(s.target.kind==='file'&&s.decision==='ALLOW') {
          const p=agents.get(s.agent)?.home||positions[0];
          flashes.push(`<circle cx="${p[0]}" cy="${p[1]}" r="${13+9*progress}" stroke="${ink}" fill="none" opacity="${.4*(1-progress)}"/>`);
        }
        if(s.target.kind==='file'&&s.decision==='ALLOW'&&files.has(s.target.path)) flashes.push(`<g>${g(safeIcon(night.files.find(f=>f.path===s.target.path)?.icon),files.get(s.target.path)[0]-12,files.get(s.target.path)[1]-12,1,ink,1.7,.5+.5*Math.sin(progress*Math.PI))}</g>`);
        if(s.target.kind==='gate') {
          tone=s.sign;
          if(s.decision==='ALLOW'){gateAngle=-80*Math.sin(progress*Math.PI);arrowOpacity=.4+.6*Math.sin(progress*Math.PI);}
          if(s.decision==='BLOCK') gateAngle=3*Math.sin(progress*Math.PI*8);
        }
      } else if(!staticFrame&&elapsed>=0&&s.target.kind==='gate') tone=s.sign;
      if((staticFrame||progress>=.65)&&(decisive||landmarkEdit)&&s.decision!=='ALLOW'&&s.target.kind!=='gate'&&r) {
        const p=r.end, waiting=s.decision==='HOLD', size=waiting?24:22, body=waiting?waitSign(24,'pencil'):noEntry(22);
        const url=waiting?`/decide#${encodeURIComponent(s.hold||'')}`:`/stop/${encodeURIComponent(s.id)}`;
        signs.push(`<g data-pop="${staticFrame?'':Math.max(0,age-.65*(timing.t1-timing.t0))*1000}">${hit(body,p[0]-size/2,p[1]-size/2,url,waiting?'Review waiting change':'View stopped work')}</g>`);
      }
    }
    host.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 358 446" aria-label="Company floor plan">
<defs><pattern id="plan-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V7" stroke="${ink}" stroke-width="1.3" opacity=".17"/></pattern><pattern id="plan-stripe" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="12" height="12" fill="${paper}"/><rect width="6" height="12" fill="var(--stop)"/></pattern></defs>
 <rect x="2" y="2" width="354" height="284" fill="${paper}"/>${lcims ? '' : '<rect x="2" y="2" width="130" height="126" fill="url(#plan-hatch)"/>'}
<g stroke="${ink}" stroke-linecap="square" fill="none"><path d="M58 286H356V2H2V286H18" stroke-width="4"/>${lcims ? '' : '<path d="M132 2V128M2 128H50M86 128H132" stroke-width="8"/><path d="M132 128H226M262 128H356M238 128V186M238 222V286" stroke-width="4"/>'}</g>
<g letter-spacing="1.3">${night.zones.map(z=>{const p={leases:[12,19],vault:[12,19],clients:[144,19],office:[12,149],public:[250,149]}[z.id];return p?text(...p,z.label):'';}).join('')}</g>${lcims ? '' : g('lock',46,8,.5,mute,2.4)}${fileMarkup}
${night.landmarks.map((l,i)=>`<rect x="152" y="${140+i*32}" width="80" height="25" rx="3" fill="${ink}"/>${text(192,157+i*32,l.label,11.5,paper,'text-anchor="middle"')}`).join('')}
<rect x="0" y="304" width="358" height="142" rx="12" fill="var(--asphalt)"/><rect x="18" y="284" width="40" height="26" fill="var(--asphalt)"/>
${paths.join('')}${flashes.join('')}${signs.join('')}
${[...agents.values()].map(a=>nested(`<g data-agent="${esc(a.id)}">${token(a.letter)}</g>`,a.home[0]-13,a.home[1]-13)).join('')}
<g letter-spacing="1.3">${text(16,325,'TURNED BACK',8.5)}${text(16,387,'WAITING AT THE GATE',8.5)}</g>${tiles(night.turnedBack,'stop',t,staticFrame)}<path d="M16 369H244" stroke="${paper}" opacity=".13"/>${tiles(night.waiting,'wait',t,staticFrame)}
<g id="plan-lamp"><circle data-halo="" cx="262" cy="320" r="11" fill="var(--${tone})" opacity=".28"/><circle data-bulb="" cx="262" cy="320" r="6" fill="var(--${tone})"/></g><rect x="254" y="330" width="16" height="14" rx="3" fill="var(--ground)"/><g transform="rotate(${gateAngle} 262 342)"><rect x="258" y="342" width="8" height="96" rx="4" fill="url(#plan-stripe)" stroke="${paper}" stroke-width=".8"/></g>
${text(314,372,counts.through,34,paper,'text-anchor="middle" font-stretch="88%"')}${text(314,388,'WENT OUT',8.5,mute,'text-anchor="middle" letter-spacing="1.3"')}
<g fill="none" stroke="var(--go-lit)" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity="${arrowOpacity}"><path d="M292 402l9 10-9 10M309 402l9 10-9 10M326 402l9 10-9 10"/></g></svg>${staticFrame?'':`<div class="progress" style="width:${clamp(t/night.replay.duration)*100}%"></div>`}`;
    if(!staticFrame) {
      for(const path of host.querySelectorAll('[data-route]')) trail(path,Number(path.dataset.progress));
      for(const [id,m] of motions) {
        const path=[...host.querySelectorAll('[data-route]')].find(p=>p.dataset.route===m.id), a=agents.get(id);
        if(!path||!a) continue;
        const p=path.getPointAtLength(path.getTotalLength()*m.progress), b=m.back;
        host.querySelector(`[data-agent="${id}"]`).setAttribute('transform',`translate(${(p.x-a.home[0])*(1-b)} ${(p.y-a.home[1])*(1-b)})`);
      }
      for(const el of host.querySelectorAll('[data-pop]')) if(el.dataset.pop!=='') {el.style.transformBox='fill-box';el.style.transformOrigin='center';pop(el,Number(el.dataset.pop));}
      for(const el of host.querySelectorAll('[data-slide]')) if(el.dataset.slide!=='') slideIn(el,Number(el.dataset.slide));
      lamp(host.querySelector('#plan-lamp'),tone,100);
    }
    return {counts,staticFrame,time:current?.time||'',jobs};
  }
  return {render};
}
