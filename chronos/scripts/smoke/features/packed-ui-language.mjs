// Quotas, missed runs and approvals need provider state. Verify their actual call sites
// in the renderer selected by the English import map, plus the packaged Russian GT output.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { packedEntries } from "../packed-entries.mjs";

const messageIds = [
  "6c07fe16ad3eac79", "9cca3054224a1637", "b425da450c2c3411", "e81f9d56570952d8",
  "e3adedbb19f4f3c8", "2045bf1f53731ff0", "c64f287c7e4ba279", "50377345c6797b72",
  "8f9c5e889e82e119", "4f2612448710480e", "1211655f91ad3165", "da13077d0386d9da",
  // Settings host, permission editor, desktop updates and resource controls.
  "e682ad64d098bb98", "3364c6fdd630d1a3", "4a7d91aa0eab9313", "62e84a2bc00bc7dc",
  "ae85896bbcfd4a67", "688fefe633059e3b", "83f267665e4c75fd", "8d6161842dcdb7a6",
  "a5de0c4285ccc8fc", "93d5f77a67470859", "74bfc2166b52f0b4", "3b27a6a490c52fa4",
  "06848260e7004d3d", "db32ba3895a24eb7", "13568b9bb5071697", "e646b714bff459ac",
  "d1e9df65f957e9f3", "7914cb40ef71a6c7", "c64cdcfaeff96665", "681444fe409490c1",
  "a63536af05ca863d", "44b7c08477214aeb", "f6939809db4e93f9",
  "0a9da88de55937b9", "66029954dc3532cb", "61dd792e35bc54e8", "1b3905e28146fb46",
  "a4620bf76d66be52", "48d82a6447468235", "ecfd6a27bd12e934", "7b0aa21dde485b57",
  "945e3cef01470796", "e57a4d755c7ec1ce", "d88ba50cc747d372", "fa2cfbf1447c4d62",
  "1a19ffd5300cba52", "816d5c0e235cd562", "d98a41c47d07d4fc", "278fe53e2273ff00",
  "0e335e8c01f23fbb", "04dc5129d8fa78c1", "fa7a2d5631b87a4b", "ee8dfb88b2190da5",
  "4bcbacc7d208e3e1", "87846c5910d14aa7", "e05a4476e173a8ae", "34f769024efe9d2f",
  "2c06706781a1a04b",
  // Narrow provider setup control (including its tooltip) and terminal input feedback.
  "4d6e99a8f2d89906", "4a2910e1cc245da8", "187e78d55e31df98", "91036859cbc457cc",
];
const catalogs = new URL("../../../../apps/web/src/i18n/translations/", import.meta.url);
const source = locale => JSON.parse(readFileSync(new URL(locale + ".json", catalogs), "utf8"));
const prefix = "apps/server/dist/client";

export async function verifyPackedLanguage(archive) {
  const en = source("en"), ru = source("ru");
  const byPath = predicate => packedEntries(archive, name => name.startsWith(prefix + "/assets/") && predicate(name.slice(prefix.length)));
  const [setup] = byPath(name => /\/chronos-english-[a-f0-9]{16}\.js$/.test(name));
  assert.ok(setup, "English bootstrap missing");
  const imports = JSON.parse(setup[1].toString().match(/^export const imports = (.+);$/m)[1]);
  const [russian] = byPath(name => /\/ru-[\w-]+\.js$/.test(name));
  assert.ok(russian, "Russian GT catalog missing");
  const shipped = (await import("data:text/javascript;base64," + russian[1].toString("base64"))).default;
  const [settingsAsset] = byPath(name => /\/olympus-settings-[a-f0-9]{16}\.js$/.test(name));
  assert.ok(settingsAsset, "Missing immutable lazy Olympus settings resource");
  const resource = settingsAsset[0].split("/").at(-1);
  const lazyImport = new RegExp("import\\(\\s*(['\"`])\\.\\/" + resource.replaceAll(".", "\\.") + "\\1\\s*\\)");
  const lazyOwners = new Map();
  for (const [file, bytes] of byPath(name => name.endsWith(".js") && !name.includes("/olympus-"))) {
    if (bytes.includes(resource)) lazyOwners.set(file.slice(prefix.length), bytes.toString());
  }
  for (const locale of ["ru", "en"]) {
    assert.ok([...lazyOwners].some(([file, js]) => {
      const selected = locale === "en" ? !Object.hasOwn(imports, file) : !Object.values(imports).includes(file);
      return selected && lazyImport.test(js);
    }), "Settings must load the immutable panels on demand in " + locale);
  }
  const missing = new Set(messageIds);
  const scopeMessages = Object.entries(en).filter(([, tree]) =>
    Array.isArray(tree) && tree[0]?.c?.[0]?.c === "Applying settings for");
  assert.equal(scopeMessages.length, 4, "Expected the project, device and checkout scope combinations");
  const scopeHashes = new Set(scopeMessages.map(([id]) => id));
  for (const [id] of scopeMessages) {
    assert.deepEqual(shipped[id], ru[id], "Missing translated scope menus for " + id);
    assert.equal(shipped[id][1].c[0].c, "на", id + " device preposition");
  }
  for (const id of messageIds) {
    assert.ok(Object.hasOwn(en, id), "Missing English message " + id);
    assert.doesNotMatch(JSON.stringify(en[id]), /\p{Script=Cyrillic}/u, id);
    assert.match(JSON.stringify(ru[id]), /\p{Script=Cyrillic}/u, id);
    assert.deepEqual(shipped[id], ru[id], id + " in the shipped Russian catalog");
  }
  // GT renders English from each component's fallback. Exclude locale/dictionary
  // assets and shadowed Russian modules, which could otherwise mask a broken fallback.
  const localeNames = readdirSync(catalogs).filter(name => name.endsWith(".json")).map(name => name.slice(0, -5));
  const locales = new RegExp("^/assets/(?:" + localeNames.join("|") + ")-[\\w-]{8}\\.js$");
  for (const [, bytes] of byPath(name => name.endsWith(".js") && !Object.hasOwn(imports, name) &&
      !locales.test(name) && !/\/assets\/(?:chronos-english|olympus)-/.test(name))) {
    const js = bytes.toString().replace(/\\u([0-9a-f]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    for (const match of js.matchAll(/\b_hash:\s*["'`]([\da-f]{16})["'`]/gu)) scopeHashes.delete(match[1]);
    for (const id of missing) {
      const message = en[id];
      const present = typeof message === "string" ? js.includes(message) :
        ['"', "'", "`"].some(q => js.includes("$_hash:" + q + id + q + ",$_tree:" + JSON.stringify(message).replaceAll('"', q)));
      if (present) missing.delete(id);
    }
    if (!missing.size && !scopeHashes.size) break;
  }
  assert.deepEqual([...missing].map(id => en[id]), [], "missing fallbacks in the selected English renderer");
  assert.deepEqual([...scopeHashes], [], "scope menus use obsolete message IDs in the shipped renderer");
  console.log("Verified both languages for " + messageIds.length + " Chronos GT messages in the package");
}
