import { expect, it } from "vite-plus/test";

import { openSettingsHost } from "./settingsHost";

it.each([true, false])("keeps an active search when prompt templates finish loading (editing=%s)", async (editing) => {
  const layout = document.createElement("div");
  layout.innerHTML = '<nav data-chronos-settings-nav data-workspace-area="settings-nav"><input role="combobox"><button>Open prompts</button></nav><section class="oly-ps-pane"></section>';
  document.body.append(layout);
  let stop: (() => void) | undefined;
  try {
    const input = layout.querySelector("input")!;
    (editing ? input : layout.querySelector("button")!).focus();
    let control!: HTMLInputElement;
    stop = openSettingsHost(layout, (scope) => {
      control = scope.document.createElement("input") as HTMLInputElement;
      layout.querySelector("section")!.append(control);
      control.focus();
    });
    expect(document.activeElement).toBe(editing ? input : control);
  } finally {
    stop?.();
    layout.remove();
  }
});
