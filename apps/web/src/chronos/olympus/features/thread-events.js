;(()=>{try{
'use strict';
if (globalThis.__olyBudget) return;

// Both modules consume the same decoded T3 records, including compact snapshot IDs.
const listeners = new Set(), endpoints = new Map(), socketEnvironments = new WeakMap();
const frameMarkers = ['provider-turn.updated','provider-thread.updated','runtime-request.updated','thread.updated','thread.metadata-updated','run.updated','run.created','"approval_request"','"user_input_request"','"secret_request"','"projection"','"snapshot"','"welcome"'];
function ingest(frame, meta = {}) {
  let socket = '';
  try { const url = new URL(meta.url); socket = url.origin + url.pathname; } catch {}
  function visit(o, ids) {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { for (const entry of o) visit(entry, ids); return; }
    ids = o.ids || ids;
    const id = value => typeof value === 'number' ? ids?.[value] : value;
    const announced=o.type==='welcome' ? o.payload?.environment?.environmentId : o.type==='snapshot' ? o.config?.environment?.environmentId : null;
    if (typeof announced==='string' && announced) {
      endpoints.set(socket, announced);
      if (meta.socket) socketEnvironments.set(meta.socket, announced);
    }
    const env = socketEnvironments.get(meta.socket) || endpoints.get(socket);
    function emit(kind, record, thread, snapshot = false) {
      if (typeof thread !== 'string' || !thread) return;
      for (const fn of listeners) { try { fn({kind, record, thread, id, env, snapshot}); } catch { /* isolate subscribers */ } }
    }
    if (o.event?.type && o.event.payload) {
      const e = o.event;
      emit(e.type, e.payload, id(e.threadId) || id(e.payload.threadId));
      return;
    }
    if (o.kind === 'thread.updated' && o.thread) {
      if (o.location !== 'archive') emit('shell', o.thread, id(o.thread.id));
      return;
    }
    if (o.snapshot?.threads) {
      for (const row of o.snapshot.threads) emit('shell', row, id(row.id), true);
      return;
    }
    const p = o.projection;
    if (p?.thread) {
      const thread = id(p.thread.id);
      emit('thread.metadata-updated', p.thread, thread, true);
      for (const row of p.providerThreads || []) emit('provider-thread.updated', row, thread, true);
      for (const row of p.providerTurns || []) emit('provider-turn.updated', row, thread, true);
      for (const row of p.runs || []) emit('run.updated', row, thread, true);
      for (const row of p.runtimeRequests || []) emit('runtime-request.updated', row, thread, true);
      return;
    }
    // Effect RPC Chunk/Exit plus the transport's batch envelopes. Never walk tool output.
    for (const key of ['values','value','exit','payload','result','data','items']) {
      if (o[key] && typeof o[key] === 'object') visit(o[key], ids);
    }
  }
  visit(frame, null);
}
if (globalThis.__olyCore?.onWsFrame) globalThis.__olyCore.onWsFrame(ingest,{contains:frameMarkers});
else if (globalThis.WebSocket) {
  globalThis.WebSocket = new Proxy(globalThis.WebSocket, {construct(target, args, ctor) {
    const ws = Reflect.construct(target, args, ctor);
    let chunks = '';
    ws.addEventListener('message', ({data}) => {
      if (typeof data !== 'string') return;
      if (data.charCodeAt(0) === 30) { chunks += data.slice(1); if (chunks.length > 64e6) chunks = ''; return; }
      const message = chunks + data; chunks = '';
      if (!frameMarkers.some(marker => message.includes(marker))) return;
      try { ingest(JSON.parse(message), {url: ws.url,socket:ws}); } catch {}
    });
    return ws;
  }});
}
function route() {
  const path = location.hash.startsWith('#/') ? location.hash.slice(1) : location.pathname;
  const parts = path.split(/[?#]/,1)[0].split('/').filter(Boolean);
  if (parts[0] === 'threads') parts.shift();
  if (parts.length !== 2 || ['settings','draft','usage','new'].includes(parts[0]) || parts[1] === 'new') return {};
  try { return {env:decodeURIComponent(parts[0]), thread:decodeURIComponent(parts[1])}; } catch { return {}; }
}
function onMount(fn) {
  if (globalThis.__olyCore?.onUiMount) globalThis.__olyCore.onUiMount(fn);
  else {
    let scheduled = false;
    new MutationObserver(records => {
      if (scheduled || !records.some(r => r.addedNodes.length && !r.target.closest?.('.chat-markdown,pre,code,.xterm,[contenteditable=true],.oly-notify-wrap'))) return;
      scheduled = true; requestAnimationFrame(() => { scheduled = false; fn(); });
    }).observe(document.documentElement, {childList:true, subtree:true});
  }
  if (globalThis.__olyCore?.onRoute) globalThis.__olyCore.onRoute(fn);
  else { addEventListener('hashchange',fn); addEventListener('popstate',fn); }
  fn();
}
const node = (tag, cls, value) => { const el=document.createElement(tag); if(cls) el.className=cls; if(value!=null) el.textContent=value; return el; };
const bus = {route,onMount,node,subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)}};
globalThis.__olyBudgetEvents = bus;
dispatchEvent(new Event('oly-thread-events-ready'));

const threads = new Map();
function usd(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value>0 ? value : null;
  return typeof value?.currency === 'string' && value.currency.toUpperCase() === 'USD' ? usd(value.amount) : null;
}
function track({kind,record:r,thread,id,env}) {
  if (kind !== 'provider-turn.updated' && kind !== 'provider-thread.updated') return;
  const session = kind === 'provider-thread.updated';
  const amount = usd(session ? r.contextUsage?.cost : (r.turnTokenUsage?.cost ?? r.tokenUsage?.cost ?? r.cost));
  const owner = id(session ? r.id : r.providerThreadId), turn = id(r.id);
  if (!amount || !owner || !turn) return;
  const key=(env||route().env||'')+'/'+thread;
  if (!threads.has(key)) threads.set(key,new Map());
  const groups=threads.get(key);
  if (!groups.has(owner)) groups.set(owner,{session:0,turns:new Map()});
  const group=groups.get(owner);
  if (session) group.session=Math.max(group.session,amount);
  else group.turns.set(turn,Math.max(group.turns.get(turn)||0,amount));
}
function total(thread,env=route().env) {
  let sum=0;
  for (const g of threads.get((env||'')+'/'+thread)?.values() || []) {
    let turns=0; for (const cost of g.turns.values()) turns+=cost;
    sum+=Math.max(g.session,turns);
  }
  return sum || null;
}
bus.subscribe(track);
globalThis.__olyBudget={total};
}catch(e){console.warn('oly thread events',e)}})();
