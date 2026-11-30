const {setTimeout: sleep} = require("node:timers/promises");

// Explorer and antivirus scanners open a fresh .lnk to read its icon. IShellLink loads and saves
// the file with write access, so a concurrent reader makes one save fail without a reason.
const RETRY_MS=[150,300,600,1200];

async function writeShortcut(write,wait=sleep) {
  for (const delay of RETRY_MS) {
    if (write()) return;
    await wait(delay);
  }
  if (!write()) throw Error("Не удалось записать ярлык");
}
module.exports={writeShortcut,RETRY_MS};
