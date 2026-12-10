;(()=>{try{
// Inline chat colors and standalone HTML for rich editors.
const C={red:['#C62828','#FF8A80'],orange:['#C25100','#FFB74D'],yellow:['#9A7300','#FFE082'],green:['#2E7D32','#81C784'],teal:['#00796B','#4DB6AC'],cyan:['#00838F','#80DEEA'],blue:['#1952C5','#8AB4FF'],purple:['#6A1B9A','#CE93D8'],pink:['#AD1457','#F48FB1'],gray:['#5B5F68','#B0BEC5'],gold:['#8A6A12','#E3BF5C'],brown:['#6D4C41','#BCAAA4']};
let day='',night='';
for(const[k,[d,n]]of Object.entries(C)){day+='--oly-c-'+k+':'+d+';--oly-bg-'+k+':color-mix(in srgb,'+d+' 16%,transparent);';night+='--oly-c-'+k+':'+n+';--oly-bg-'+k+':color-mix(in srgb,'+n+' 26%,transparent);'}
const css=':root{'+day+'}:root.dark{'+night+'}.chat-markdown mark{background:color-mix(in srgb,#F2C94C 45%,transparent);color:inherit;border-radius:3px;padding:0 .15em}:root.dark .chat-markdown mark{background:color-mix(in srgb,#E3BF5C 32%,transparent)}.chat-markdown u{text-decoration-thickness:1px;text-underline-offset:.18em}';
function addStyle(){if(document.getElementById('oly-rich-text'))return;const s=document.createElement('style');s.id='oly-rich-text';s.textContent=css;(document.head||document.documentElement).append(s)}
document.head?addStyle():addEventListener('DOMContentLoaded',addStyle);
const FMT='[data-oly-rich],mark,u';
const SAFE=new Set(['color','background-color','font-weight','font-style','text-decoration','text-decoration-line']);
function portableColor(mode,name,fallback){
 const key=name==='grey'?'gray':name,hex=C[key]?.[0]||fallback;
 if(mode==='c')return hex;
 if(/^#[0-9a-f]{6}$/i.test(hex))return '#'+[1,3,5].map(i=>Math.round(parseInt(hex.slice(i,i+2),16)*.16+255*.84).toString(16).padStart(2,'0')).join('');
 return fallback;
}
function portableStyle(value){
 return String(value).replace(/var\(--oly-(bg|c)-([a-z]+),\s*([a-z]+)\)/gi,(_,m,n,f)=>portableColor(m,n,f)).split(';').flatMap(part=>{
  const i=part.indexOf(':');if(i<1)return[];let k=part.slice(0,i).trim().toLowerCase(),v=part.slice(i+1).trim();
  if(k==='background')k='background-color';
  return SAFE.has(k)&&v&&!/var\(|color-mix\(|url\(|expression\(/i.test(v)?[k+':'+v]:[];
 }).join(';');
}
function serialize(root){
 const clone=root.cloneNode(true),els=[...(clone.nodeType===1?[clone]:[]),...clone.querySelectorAll('*')];
 for(const el of els){
  if(el.matches('button,svg,[aria-hidden="true"],script,style')){el.remove();continue}
  let style=portableStyle(el.getAttribute('style')||'');
  if(el.matches('mark'))style+=';background-color:#FFE58F';
  if(el.matches('u'))style+=';text-decoration:underline';
  for(const attr of [...el.attributes])if(attr.name==='class'||attr.name==='id'||attr.name.startsWith('data-')||attr.name.startsWith('on'))el.removeAttribute(attr.name);
  if(style)el.setAttribute('style',style.replace(/^;/,''));else el.removeAttribute('style');
 }
 const box=document.createElement('div');box.append(clone);
 return '<meta charset="utf-8">'+box.innerHTML;
}
function selectionPayload(){
 const selection=getSelection();if(!selection||selection.isCollapsed||selection.rangeCount!==1)return null;
 const range=selection.getRangeAt(0),element=n=>n.nodeType===1?n:n.parentElement;
 const start=element(range.startContainer),end=element(range.endContainer);
 if(!start||!end||start.closest('pre,code,[contenteditable="true"],textarea,input'))return null;
 const md=start.closest('.chat-markdown');if(!md||end.closest('.chat-markdown')!==md)return null;
 let fragment=range.cloneContents();
 if(!fragment.querySelector(FMT)&&!start.closest(FMT))return null;
 let ancestor=element(range.commonAncestorContainer);
 while(ancestor&&ancestor!==md&&md.contains(ancestor)){
  const shell=ancestor.cloneNode(false);shell.append(fragment);fragment=shell;ancestor=ancestor.parentElement;
 }
 return {plain:selection.toString(),html:serialize(fragment)};
}
addEventListener('copy',e=>{
 if(!e.clipboardData)return;const payload=selectionPayload();if(!payload)return;
 e.clipboardData.setData('text/plain',payload.plain);e.clipboardData.setData('text/html',payload.html);e.preventDefault();
},true);
let pending=null;
addEventListener('click',e=>{
 pending=null;const b=e.target instanceof Element&&e.target.closest('button');if(!b)return;
 const label=(b.getAttribute('aria-label')||'')+' '+(b.getAttribute('title')||'')+' '+(b.textContent||'');
 if(!/copy|копир/i.test(label))return;
 const row=b.closest('[data-timeline-row-id],[data-message-id]');
 const md=row?.querySelector('.chat-markdown');if(md?.querySelector(FMT))pending={md,at:Date.now()};
},true);
function take(){const p=pending;pending=null;return p&&Date.now()-p.at<4000&&p.md.isConnected?p.md:null}
const cb=navigator.clipboard;
if(cb&&cb.write&&typeof ClipboardItem!=='undefined'){
 const write=cb.write.bind(cb),writeText=cb.writeText?.bind(cb);
 function item(md,plain){return new ClipboardItem({'text/plain':new Blob([plain],{type:'text/plain'}),'text/html':new Blob([serialize(md)],{type:'text/html'})})}
 cb.write=async function(items){const md=take();if(!md)return write(items);const first=items[0];if(!first?.types?.includes('text/plain'))return write(items);
  const plain=await(await first.getType('text/plain')).text();
  return write([item(md,md.innerText||plain)]).catch(()=>write(items));
 };
 if(writeText)cb.writeText=function(text){const md=take();if(!md||typeof text!=='string')return writeText(text);
  return write([item(md,md.innerText||text)]).catch(()=>writeText(text));
 };
}
globalThis.__olyRichText={palette:C,serialize,selectionPayload,portableStyle};
}catch(e){console.warn('oly rich-text',e)}})();
