import { ProviderDriverKind, type ServerProviderApp } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { providerClients } from "../../components/settings/providerDriverMeta";
import { deriveProviderSettingsFields } from "../../components/settings/ProviderSettingsForm";
import {
  codexAppMentionSlug,
  localizeCodexAppsField,
  searchProviderApps,
} from "./codexApps";

const SAMPLE_APPS: ReadonlyArray<ServerProviderApp> = [
  { id: "c_gmail", name: "Gmail", description: "Search and send mail" },
  { id: "c_drive", name: "Google Drive", description: "Browse cloud documents" },
  { id: "c_github", name: "GitHub", description: "Repositories and pull requests" },
];

describe("codexApps web helpers", () => {
  it("generates mention slugs matching Codex token syntax", () => {
    expect(codexAppMentionSlug("Gmail")).toBe("gmail");
    expect(codexAppMentionSlug("Google Drive")).toBe("google-drive");
    expect(codexAppMentionSlug("Почта", "connector_abc")).toBe("connector_abc");
  });

  it("ranks exact and prefix matches before description matches", () => {
    expect(searchProviderApps(SAMPLE_APPS, "")).toHaveLength(3);
    expect(searchProviderApps(SAMPLE_APPS, "g").map((app) => app.name)).toEqual([
      "GitHub",
      "Gmail",
      "Google Drive",
    ]);
    expect(searchProviderApps(SAMPLE_APPS, "google-drive").map((app) => app.id)).toEqual([
      "c_drive",
    ]);
    expect(searchProviderApps(SAMPLE_APPS, "documents").map((app) => app.id)).toEqual(["c_drive"]);
  });

  it("derives and localizes the Codex chatGptApps switch field in EN and RU", () => {
    const codex = providerClients.get(ProviderDriverKind.make("codex"));
    expect(codex).toBeDefined();
    const field = deriveProviderSettingsFields(codex!).find((item) => item.key === "chatGptApps");
    expect(field).toBeDefined();
    expect(field?.control).toBe("switch");
    expect(field?.defaultBooleanValue).toBe(true);

    const ruField = localizeCodexAppsField(field!, "ru-RU");
    expect(ruField.label).toBe("Приложения и плагины ChatGPT");
    expect(ruField.description).toContain("ChatGPT");

    const enField = localizeCodexAppsField(field!, "en-US");
    expect(enField.label).toBe("ChatGPT apps & plugins");

    const untouched = localizeCodexAppsField({ key: "binaryPath", label: "Binary path" }, "ru-RU");
    expect(untouched.label).toBe("Binary path");
  });
});
