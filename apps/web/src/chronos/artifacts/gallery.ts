import "./webGallery.css";
import russianWords from "../../../../../chronos/l10n/artifacts.ru.json";
import englishWords from "../../../../../chronos/l10n/artifacts.en.json";
import { getActiveLocale } from "../../i18n/messages";

export function getArtifactWords(locale = getActiveLocale()): typeof russianWords {
  return locale.startsWith("ru") ? russianWords : englishWords;
}
export const galleryUrl = "http://127.0.0.1:4519/artifacts.html";
const viewer = "http://127.0.0.1:4519/artifact-view.html?id=";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export function artifactId(raw: string | null | undefined) {
  // Chat history can contain links published before the gallery moved.
  const legacyViewer = "http://127.0.0.1:4520/artifact-view.html?id=";
  const prefix = raw?.startsWith(viewer) ? viewer : legacyViewer;
  if (!raw?.startsWith(prefix)) return null;
  const id = raw.slice(prefix.length);
  return uuid.test(id) ? id : null;
}
export function artifactUrl(id:string) {return viewer+id;}

export async function openArtifactsUrl(url:string) {
  if (!window.desktopBridge) {
    const id = artifactId(url);
    const target = new URL(id ? artifactUrl(id) : galleryUrl);
    target.search = new URL(url).search;
    if (target.pathname === "/artifacts.html") {
      const root = document.documentElement;
      const colors = getComputedStyle(root);
      const theme = new URLSearchParams({theme:root.classList.contains("dark") ? "dark" : "light"});
      for (const [key, token] of Object.entries({bg:"background",fg:"foreground",panel:"card",border:"border",accent:"accent",primary:"primary"})) {
        theme.set(key,colors.getPropertyValue("--"+token).trim());
      }
      target.hash = theme.toString();
    }
    const words = getArtifactWords();
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-label", id ? words.viewer : words.library);
    dialog.className = "chronos-web-gallery";
    const close = document.createElement("button");
    close.textContent = words.close;
    close.onclick = () => dialog.close();
    const frame = document.createElement("iframe");
    frame.title = id ? words.viewer : words.library;
    frame.src = target.href;
    dialog.append(close, frame);
    dialog.addEventListener("close", () => dialog.remove(), {once:true});
    document.body.append(dialog);
    dialog.showModal();
    return;
  }
  const {openArtifactTab} = await import("./panel");
  if (await openArtifactTab(url)) return;
  const {openLibraryDialog} = await import("./Library");
  openLibraryDialog(url);
}
export const openArtifactGallery = () => openArtifactsUrl(galleryUrl);
export function onArtifactRequest(event:Event) {
  const [action,id,...extra] = String((event as CustomEvent).detail).split("/");
  if (extra.length || (action !== "open" && action !== "delete") || !id || !uuid.test(id)) return;
  void openArtifactsUrl(action === "delete" ? galleryUrl+"?delete="+id : viewer+id);
}
