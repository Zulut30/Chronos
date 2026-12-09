import { artifactStore } from "./tools.mjs";

export async function galleryRequest(action, body) {
  const db = await artifactStore();
  switch (action) {
    case "list": return db.list().map(({source, ...card}) => card);
    case "open": return openInDesktop(body.id, false);
    case "history": return db.history(body.id);
    case "restore": return db.restore(body.id, body.version, body.expectedVersion);
    case "pin":
      if (typeof body.pinned !== "boolean") throw Error("Выберите состояние закрепления");
      return db.pin(body.id, body.pinned);
    case "recover": return db.recover(body.id);
    case "delete": return db.remove(body.id, body.expectedVersion);
    default: throw Error("Неизвестное действие");
  }
}

async function openInDesktop(id, confirmDelete) {
  const { deliverToDesktop } = await import("./desktop-bridge.mjs");
  const delivered = await deliverToDesktop(id, confirmDelete);
  if (!delivered) throw Error("Откройте окно Chronos и повторите");
  return {id, delivered, confirmationRequested:confirmDelete};
}

export async function showArtifact(id, confirmDelete = false) {
  const base = process.env.OLY_FILES_URL || "http://127.0.0.1:4519";
  const res = await fetch(new URL("/api/artifacts/show",base), {method:"POST", redirect:"error",
    headers:{"content-type":"application/json","x-oly":"1"}, body:JSON.stringify({id,confirmDelete})});
  if (!res.ok) throw Error("Не удалось открыть артефакт в Chronos");
  return res.json();
}

export async function serveGallery(req, res, pathname, send, readJson) {
  if (req.method === "GET") {
    if (pathname.startsWith("/chronos-ui-")) {
      const { serveLanguageAsset } = await import("../ui-language/serve.mjs");
      if (await serveLanguageAsset(pathname, res)) return;
    }
    const types = {"/artifacts.html":"text/html", "/artifact-view.html":"text/html",
      "/artifacts.js":"text/javascript", "/artifacts.css":"text/css"};
    if (!Object.hasOwn(types, pathname)) return send(res, 404, {error:"not found"});
    const { readFile } = await import("node:fs/promises");
    const bytes = await readFile(new URL("./public" + pathname, import.meta.url));
    res.writeHead(200, {"content-type":types[pathname] + "; charset=utf-8", "cache-control":"no-store", "x-content-type-options":"nosniff"});
    return res.end(bytes);
  }
  if (req.method !== "POST" || req.headers["x-oly"] !== "1") return send(res, 403, {error:"forbidden"});
  const action = pathname.slice("/api/artifacts/".length);
  const ownOrigin = req.headers.origin === "http://" + req.headers.host;
  if (!ownOrigin && !(action === "show" && !req.headers.origin)) return send(res, 403, {error:"forbidden origin"});
  const body = await readJson(req);
  return send(res, 200, action === "show" ? await openInDesktop(body.id, body.confirmDelete === true) : await galleryRequest(action, body));
}
