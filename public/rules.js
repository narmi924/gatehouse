import { stopSign, waitSign, goDot } from './ui/signs.js';
import { icon } from './ui/icons.js';
import { pop, flip } from './ui/motion.js';
const $ = id => document.getElementById(id);
function node(tag, cls, text) { const n=document.createElement(tag); if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n; }
function sign(rule,size=40){const n=node('span','sign');n.innerHTML=rule.sign==='go'?goDot(16):rule.sign==='wait'?waitSign(size,rule.icon):stopSign(size,rule.icon);return n;}
async function request(url,options){const res=await fetch(url,options);const data=await res.json();if(!res.ok)throw new Error(data.error||'Unable to load rules.');return data;}
let data;
function heading(animate=false){const text=data.pending?`${data.pending} rules to check.`:'Your rules.';if(animate)flip($('heading'),data.pending+1,text);else $('heading').textContent=text;}
function highlighted(quote,label){const p=node('p');const shared=new Set((label.toLowerCase().match(/[a-z]+|\d[\d,.]*/g)||[]).filter(w=>w.length>3||/\d/.test(w)));for(const part of String(quote).split(/([a-z]+|\d[\d,.]*)/gi))p.append(shared.has(part.toLowerCase())?node('mark','',part):document.createTextNode(part));return p;}
function row(rule,personal){
 const wrap=node('article','rule'),line=node('div','row'),open=node('button','open'),badge=sign(rule),copy=node('span','copy'),detail=node('div','detail');open.type='button';open.setAttribute('aria-expanded','false');detail.id=`detail-${rule.id}`;open.setAttribute('aria-controls',detail.id);detail.hidden=true;copy.append(node('span','title',rule.label));
 if(personal){const sources=rule.sources||[];const first=sources[0];copy.append(node('span','source',first?`${rule.draft?'Drafted by QwenWork from ':''}${first.source||first.file.split('/').pop()}${sources.length>1?' +'+(sources.length-1):''}`:''));for(const source of sources){detail.append(highlighted(source.quote||'',rule.label),node('p','file',source.file));}if(rule.status==='refused')detail.append(node('p','why',(rule.problems||[]).join(' ')||'This rule was not used.'));}
 else{detail.append(node('p','',rule.say),node('p','why',`Tried in our trials: ${rule.why}`));}
 open.append(badge,copy);open.onclick=()=>{detail.hidden=!detail.hidden;open.setAttribute('aria-expanded',String(!detail.hidden));};line.append(open);
 if(personal){const state=node('span');line.append(state);const paint=()=>{state.replaceChildren();if(rule.status==='confirmed'){state.className='confirmed';state.innerHTML=icon('tick',16);state.setAttribute('aria-label','Confirmed');}else if(rule.status==='refused'){state.className='refused';state.textContent='Not used';}else if(rule.status==='rejected'){state.className='refused';state.style.color='var(--mute)';state.textContent='You said no.';line.style.opacity='.45';}else{const button=node('button','right','Right');button.type='button';button.setAttribute('aria-label',`Confirm: ${rule.label}`);button.onclick=async()=>{button.disabled=true;try{await request(`/api/rules/${encodeURIComponent(rule.id)}/confirm`,{method:'POST'});rule.status='confirmed';data.pending=Math.max(0,data.pending-1);paint();pop(badge);heading(true);$('status').hidden=true;}catch(e){$('status').hidden=false;$('status').textContent=e.message;button.disabled=false;}};state.append(button);if(rule.draft){const no=node('button','notthis','Not this');no.type='button';no.setAttribute('aria-label',`Reject: ${rule.label}`);no.onclick=async()=>{no.disabled=true;try{await request(`/api/rules/${encodeURIComponent(rule.id)}/reject`,{method:'POST'});rule.status='rejected';data.pending=Math.max(0,data.pending-1);paint();heading(true);}catch(e){$('status').hidden=false;$('status').textContent=e.message;no.disabled=false;}};state.prepend(no);state.style.display='flex';state.style.gap='6px';}}};paint();}
 wrap.append(line,detail);return wrap;
}
try{
 data=await request('/api/rules');heading();$('count').textContent=data.yours.length;$('yours').replaceChildren(...data.yours.map(r=>row(r,true)));$('house').replaceChildren(...data.house.map(r=>row(r,false)));
   $('house-label').querySelector('span').textContent=data.house.length;
  const addresses=node('section');addresses.setAttribute('aria-labelledby','addresses-label');
  const label=node('h2','label','APPROVED ADDRESSES');label.id='addresses-label';addresses.append(label);
  for(const address of data.approvedDomains||[]){const line=node('div','row'),copy=node('span','copy');const date=new Date(address.at);const when=Number.isNaN(date.getTime())?'date unavailable':date.toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'Asia/Singapore'});copy.append(node('span','title',address.domain),node('span','source',`for ${address.forOrg||'client not recorded'} · ${when}`));line.append(sign({sign:'go',icon:'mail'}),copy);addresses.append(line);}
  if(!(data.approvedDomains||[]).length)addresses.append(node('p','source','No new addresses approved yet.'));
  $('yours').parentElement.after(addresses);
  for(const rule of data.kit){const b=node('button','kit-tile');b.type='button';b.setAttribute('aria-label',`${rule.id}: ${rule.label}`);b.setAttribute('aria-pressed','false');b.append(sign(rule,32),node('span','',rule.id));b.onclick=()=>{for(const tile of $('kit').children)tile.setAttribute('aria-pressed','false');b.setAttribute('aria-pressed','true');$('kit-detail').replaceChildren(node('strong','',rule.label),node('p','',rule.say));};$('kit').append(b);}
 $('status').hidden=true;
}catch(e){$('status').textContent=e.message;}
