import * as NodeFS from "node:fs";
import { stripVTControlCharacters } from "node:util";

// Match the old occurrence at its use site. A second identical English label is still new.
const zip = ["previewFailureMessages", "binaryPreview.worker", "document.worker", "imageDecode.worker",
  "largeText.worker", "officePreview.worker", "presentation.worker", "spreadsheet.worker",
  // T3 5452 keeps the English log text of each ZipError code in a shared chunk; the UI reads GT.
  "zipError"];
const expected = [
  ...zip.map(chunk => [[chunk], "broad", "Preview limited to files under 50 MB.", '"file-too-large":']),
  // paletteSearch.ts can be shared by any of these chunks (5452 moves it with sourceControlPresentation).
  // Consume this source occurrence only once.
  [["projectGrouping", "threadSearch", "sourceControlPresentation"], "label", "Project", 'field:`project`,label:`Project`,text:'],
  [["utils", "button"], "broad", "File comment", 'new Map([[`File comment`,'],
  // The EIP-1193 wallet fallback in Clerk's managed sign-in shell is library text, not Chronos UI.
  ...[1, 2].map(() => [["ElectronManagedAuthShell"], "broad", "Unspecified error message.", "{standard:`EIP-3085`,"]),
];
const log = stripVTControlCharacters(NodeFS.readFileSync(process.argv[2], "utf8"));
const summary = [...log.matchAll(/Remaining English occurrences: (\d+); replacements:/g)];
if (summary.length !== 1 || log.includes("Expected one chunk containing src/main.tsx")) {
  throw Error("Missing or ambiguous Olympus translation pass / runtime host");
}
const lines = [...log.matchAll(/(?:^|\n)[^\n]*?(assets\/([^/\n]+?)-[\w-]+\.js@\d+) (\w+) ("(?:\\.|[^"\\])*") \(([^)]+)\) ("(?:\\.|[^"\\])*")/g)];
if (lines.length !== Number(summary[0][1])) throw Error("Incomplete Olympus translation diagnostics: " + lines.length + "/" + summary[0][1]);
for (const [, where, chunk, table, literal, reason, snippet] of lines) {
  const key = JSON.parse(literal), context = JSON.parse(snippet);
  const index = expected.findIndex(([chunks, group, text, marker]) =>
    chunks.includes(chunk) && group === table && text === key && context.includes(marker) && reason === "unrecognized or ambiguous usage");
  if (index >= 0) expected.splice(index, 1);
  else {
    console.error("Olympus translation:", where, table, literal, reason, context);
    process.exitCode = 1;
  }
}
console.log("Reviewed bundle occurrences:", lines.length);
