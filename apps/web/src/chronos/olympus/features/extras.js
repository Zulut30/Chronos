;(()=>{try{
const css=document.createElement("style");(document.head||document.documentElement).append(css);
function ensureComposer(){globalThis.__olyPlanUi?.mount()}
function render(){globalThis.__olyPlanUi?.sync()}
/* No polling: route changes (pushState included) re-sync the answer-mode pill, mounts re-check the buttons.
   With 05-oly-core: onRoute + onUiMount (chat streaming never wakes this); without it: own observer + URL check. */
let pending=false,href=location.href;
const routed=()=>{if(location.href!==href){href=location.href;render()}};
const tick=()=>{pending=false;ensureComposer();routed()};
const start=()=>{const core=globalThis.__olyCore;
 if(core&&typeof core.onUiMount==='function'&&typeof core.onRoute==='function'){core.onUiMount(tick);core.onRoute(()=>{href=location.href;render()})}
 else{new MutationObserver(()=>{if(!pending){pending=true;requestAnimationFrame(tick)}}).observe(document.body,{childList:true,subtree:true});
  for(const t of['popstate','hashchange'])addEventListener(t,routed)}
 tick()};
document.body?start():addEventListener('DOMContentLoaded',start);
/* ---- Smooth chat (wave2 «smooth», measured in olympus-v3/wave2-20261118/reports/smooth.md) ----
   1) [data-oly-busy] on the conversation area and the sidebar while the open chat works (thread switch, send, streaming).
      The Olympus theme pauses its decorative infinite animations under this flag: a running animation re-resolves its
      pseudo-element styles every frame (≈60–100 ms of main thread per 2 s of streaming); paused = same cost as none.
      Not on <html>: toggling a root attribute that pseudo-element rules depend on restyles the whole tree (measured 17.9 ms
      vs 1.5 ms scoped), and it is applied in rAF, never inside the input task.
   2) Thread switch: the timeline fades in (html[data-oly-chat-enter], opacity only — LegendList positions the rows itself).
      Started from a MutationObserver callback once rows of the new thread are in the DOM, i.e. before their first paint,
      never during the native render freeze (the old content does not blink).
   3) Send: the new user bubble (data-message-id = messageId of the outgoing message.dispatch) slides in.
   No timers polling; prefers-reduced-motion turns 2) and 3) off. */
(()=>{try{
 const root=document.documentElement,RM=matchMedia('(prefers-reduced-motion: reduce)');
 css.textContent+=`
@keyframes oly-chat-in{from{opacity:0}to{opacity:1}}
@keyframes oly-msg-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
:root[data-oly-chat-enter] .messages-timeline-scroll{animation:oly-chat-in .22s ease-out both}
@media (prefers-reduced-motion:reduce){:root[data-oly-chat-enter] .messages-timeline-scroll{animation:none}}`;
 const bubbleCss=document.createElement('style');bubbleCss.setAttribute('data-oly-smooth','');
 /* busy: one timer, extended by bumping the deadline (streaming calls this per mutation batch); the attribute follows in rAF */
 const HOSTS='[data-workspace-area^=conv],[data-slot=sidebar-inner]';
 let until=0,busyTimer=0,isBusy=false,applyRaf=0;
 const apply=()=>{applyRaf=0;for(const e of document.querySelectorAll(HOSTS))if(e.hasAttribute('data-oly-busy')!==isBusy)isBusy?e.setAttribute('data-oly-busy',''):e.removeAttribute('data-oly-busy')};
 const setBusy=v=>{if(isBusy===v)return;isBusy=v;if(!applyRaf)applyRaf=requestAnimationFrame(apply)};
 const check=()=>{busyTimer=0;const left=until-performance.now();if(left>20){busyTimer=setTimeout(check,left);return}setBusy(false)};
 const busy=ms=>{const t=performance.now()+ms;if(t>until)until=t;setBusy(true);if(!busyTimer)busyTimer=setTimeout(check,ms)};
 /* 1) streaming / any change inside the conversation area keeps the flag for 1.2 s; the once-a-second elapsed-time counter
    of a running turn (.tabular-nums) alone does not — otherwise the scene would stay frozen while an agent runs tools */
 const tick=n=>{const e=n&&(n.nodeType===1?n:n.parentElement);return!!(e&&e.closest('.tabular-nums'))};
 let watched=null;const convMo=new MutationObserver(rs=>{for(const r of rs)if(!tick(r.target)){busy(1200);return}});
 const watch=()=>{const a=document.querySelector('[data-workspace-area^=conv]');if(a===watched)return;convMo.disconnect();watched=a;if(a)convMo.observe(a,{childList:true,subtree:true,characterData:true});if(isBusy&&!applyRaf)applyRaf=requestAnimationFrame(apply)};
 /* 2) thread switch */
 let lastThread,enterMo=null,enterStop=0,enterOff=0;
 const msgIds=()=>{const s=new Set();for(const e of document.querySelectorAll('[data-message-id]'))s.add(e.getAttribute('data-message-id'));return s};
 const enter=()=>{if(enterMo){enterMo.disconnect();enterMo=null}clearTimeout(enterStop);root.setAttribute('data-oly-chat-enter','');
  clearTimeout(enterOff);enterOff=setTimeout(()=>root.removeAttribute('data-oly-chat-enter'),420)};
 const onThread=id=>{if(id===lastThread)return;const first=lastThread===undefined;lastThread=id;busy(1600);watch();
  if(first||!id||RM.matches)return;
  if(enterMo)enterMo.disconnect();const old=msgIds();
  enterMo=new MutationObserver(()=>{for(const e of document.querySelectorAll('[data-message-id]'))if(!old.has(e.getAttribute('data-message-id'))){enter();return}});
  enterMo.observe(document.querySelector('main')||document.body,{childList:true,subtree:true});
  clearTimeout(enterStop);enterStop=setTimeout(()=>{if(enterMo){enterMo.disconnect();enterMo=null}},2500)};
 /* 3) send */
 let bubbleOff=0;
 const onSend=m=>{const p=m&&m.payload;if(!p||p.type!=='message.dispatch')return;busy(3000);if(RM.matches||!p.messageId)return;
  if(!bubbleCss.isConnected)(document.head||root).append(bubbleCss);
  bubbleCss.textContent='[data-message-id="'+CSS.escape(String(p.messageId))+'"] [data-user-message-bubble]{animation:oly-msg-in .24s cubic-bezier(.2,.7,.2,1) both}';
  clearTimeout(bubbleOff);bubbleOff=setTimeout(()=>{bubbleCss.textContent=''},800)};
 const startSmooth=()=>{const core=globalThis.__olyCore;
  const tid=()=>{const r=core&&typeof core.route==='function'?core.route():null;if(r&&'threadId' in r)return r.threadId||null;const m=location.pathname.match(/^\/[^/]+\/([0-9a-f-]{36})(?:\/|$)/i);return m?m[1]:null};
  onThread(tid());watch();
  if(core&&typeof core.onRoute==='function')core.onRoute(r=>onThread(r&&r.threadId||null));
  else for(const t of['popstate','hashchange'])addEventListener(t,()=>onThread(tid()));
  if(core&&typeof core.onUiMount==='function')core.onUiMount(watch);
  if(core&&typeof core.onWsSend==='function')core.onWsSend(onSend,{contains:['message.dispatch']})};
 globalThis.__olySmooth={busy,enter,onThread,onSend,get state(){return{busy:isBusy,thread:lastThread,watching:!!watched}}};
 document.body?startSmooth():addEventListener('DOMContentLoaded',startSmooth);
}catch(e){console.warn('oly smooth',e)}})();
}catch(e){console.warn('olympus extras',e)}})();
