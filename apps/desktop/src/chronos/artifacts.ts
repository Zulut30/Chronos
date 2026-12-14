import * as Electron from "electron";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Electron resolves the packaged preload before attaching a guest.
import * as NodePath from "node:path";

interface Runtime {
  attach(event: Electron.Event, prefs: Electron.WebPreferences, params: {src?:string;partition?:string}): void;
  protect(contents: Electron.WebContents): boolean;
}
let runtime: Runtime | undefined;
export function attachArtifact(event: Electron.Event, prefs: Electron.WebPreferences, params: {src?:string;partition?:string}) {
  if (!params.partition?.startsWith("persist:chronos-artifact-") && !params.partition?.startsWith("chronos-artifact-history-")) return false;
  runtime ??= require(NodePath.join(process.resourcesPath,"chronos-services","artifacts","runtime.cjs")) as Runtime;
  runtime.attach(event,prefs,params);
  return true;
}
export function protectArtifact(contents: Electron.WebContents) {
  return runtime?.protect(contents) ?? false;
}

export function registerArtifactLibrary() {
  const channel = "chronos:artifact-library";
  Electron.ipcMain.handle(channel, (event, action: string, args: unknown) => {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame ||
        !event.senderFrame.url.startsWith("t3code://app/")) throw Error("Откройте библиотеку в Chronos");
    return require(NodePath.join(process.resourcesPath,"chronos-services","artifacts","library.cjs")).request(action,args);
  });
  return () => Electron.ipcMain.removeHandler(channel);
}
