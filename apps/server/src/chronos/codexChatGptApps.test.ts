import * as NodeAssert from "node:assert/strict";

import { CodexSettings, type ServerProviderApp } from "@t3tools/contracts";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { describe, it } from "vite-plus/test";

import {
  codexAppMentionSlug,
  codexChatGptAppsFeatureArgs,
  extractCodexAppMentions,
  parseCodexInstalledApps,
  probeCodexInstalledApps,
  resolveCodexAppToolContext,
} from "./codexChatGptApps.ts";
import {
  codexAppServerArgs,
  codexExecLaunchArgs,
  codexMcpListLaunchArgs,
} from "../provider/codexLaunchArgs.ts";
import { mcpToolPresentation } from "../provider/CodexToolPresentation.ts";

const SAMPLE_APPS: ReadonlyArray<ServerProviderApp> = [
  {
    id: "connector_2128aebfecb84f64a069897515042a44",
    name: "Gmail",
    description: "Search and send emails",
    iconUrl: "https://cdn.example.com/gmail.png",
    iconUrlDark: "https://cdn.example.com/gmail-dark.png",
  },
  {
    id: "connector_5f3c8c41a1e54ad7a76272c89e2554fa",
    name: "Google Drive",
    description: "Read Drive files",
  },
  {
    id: "connector_76869538009648d5b282a4bb21c3d157",
    name: "GitHub",
    description: "Inspect pull requests and issues",
  },
];

describe("codexChatGptApps", () => {
  it("defaults CodexSettings.chatGptApps to true", () => {
    const decoded = Schema.decodeUnknownSync(CodexSettings)({});
    NodeAssert.strictEqual(decoded.chatGptApps, true);
    const disabled = Schema.decodeUnknownSync(CodexSettings)({ chatGptApps: false });
    NodeAssert.strictEqual(disabled.chatGptApps, false);
  });

  it("wires feature flags into codexAppServerArgs while keeping exec/mcp-list disabled", () => {
    NodeAssert.deepStrictEqual(codexChatGptAppsFeatureArgs(true), [
      "-c",
      "features.apps=true",
      "-c",
      "features.plugins=true",
      "-c",
      "features.connectors=true",
    ]);
    NodeAssert.deepStrictEqual(
      codexAppServerArgs("-c features.apps=false", undefined, { chatGptApps: true }),
      [
        "app-server",
        "-c",
        "thread_unload_delay_secs=0",
        "-c",
        "features.apps=true",
        "-c",
        "features.plugins=true",
        "-c",
        "features.connectors=true",
        "-c",
        "features.apps=false",
      ],
    );
    NodeAssert.deepStrictEqual(codexAppServerArgs("", undefined, { chatGptApps: false }), [
      "app-server",
      "-c",
      "thread_unload_delay_secs=0",
      "-c",
      "features.apps=false",
      "-c",
      "features.plugins=false",
      "-c",
      "features.connectors=false",
    ]);
    NodeAssert.deepStrictEqual(
      codexExecLaunchArgs("--enable apps --enable plugins --enable connectors --enable foo"),
      ["--enable", "foo"],
    );
    NodeAssert.deepStrictEqual(
      codexMcpListLaunchArgs("--enable=apps --enable=plugins --enable=connectors --enable=foo"),
      ["--enable=foo"],
    );
  });

  it("generates stable ASCII mention slugs and extracts deduplicated UserInput mentions", () => {
    NodeAssert.strictEqual(codexAppMentionSlug("Gmail"), "gmail");
    NodeAssert.strictEqual(codexAppMentionSlug("Google Drive"), "google-drive");
    NodeAssert.strictEqual(
      codexAppMentionSlug("Почта", "connector_2128aebfecb84f64a069897515042a44"),
      "connector_2128aebfecb84f64a069897515042a44",
    );

    const mentions = extractCodexAppMentions(
      "Check $Gmail for invoices over $20 and compare with $google-drive and $gmail again.",
      SAMPLE_APPS,
    );
    NodeAssert.deepStrictEqual(mentions, [
      {
        type: "mention",
        name: "Gmail",
        path: "app://connector_2128aebfecb84f64a069897515042a44",
      },
      {
        type: "mention",
        name: "Google Drive",
        path: "app://connector_5f3c8c41a1e54ad7a76272c89e2554fa",
      },
    ]);
  });

  it("filters callable apps and merges metadata with safe fallback on app/read failure", async () => {
    const parsed = parseCodexInstalledApps(
      {
        apps: [
          { id: "c_disabled", runtimeName: "Disabled", enabled: false, callable: true },
          { id: "c_uncallable", runtimeName: "NoTools", enabled: true, callable: false },
          { id: "c_drive", runtimeName: "Drive Runtime", enabled: true, callable: true },
          { id: "c_gmail", runtimeName: "Gmail Runtime", enabled: true, callable: true },
        ],
      },
      {
        apps: [
          {
            id: "c_gmail",
            name: "Gmail",
            description: "Mail connector",
            iconUrl: "https://cdn.example.com/gmail.png",
            iconUrlDark: "javascript:alert(1)",
          },
        ],
        missingAppIds: ["c_drive"],
      },
    );
    NodeAssert.deepStrictEqual(parsed, [
      { id: "c_drive", name: "Drive Runtime" },
      {
        id: "c_gmail",
        name: "Gmail",
        description: "Mail connector",
        iconUrl: "https://cdn.example.com/gmail.png",
      },
    ]);

    let calls = 0;
    const disabledResult = await Effect.runPromise(
      probeCodexInstalledApps({
        client: {
          request: (() => {
            calls += 1;
            return Effect.die("should not call");
          }) as never,
        },
        enabled: false,
        deadlineMs: Date.now() + 5_000,
      }),
    );
    NodeAssert.deepStrictEqual(disabledResult, []);
    NodeAssert.strictEqual(calls, 0);

    const fallbackResult = await Effect.runPromise(
      probeCodexInstalledApps({
        client: {
          request: ((method: string) => {
            if (method === "app/installed") {
              return Effect.succeed({
                apps: [{ id: "c_gmail", runtimeName: "Gmail", enabled: true, callable: true }],
              });
            }
            return Effect.fail(new Error("read failed"));
          }) as never,
        },
        enabled: true,
        deadlineMs: Date.now() + 5_000,
      }),
    );
    NodeAssert.deepStrictEqual(fallbackResult, [{ id: "c_gmail", name: "Gmail" }]);
  });

  it("formats ChatGPT app tool calls with app name, action title, and catalog icon", async () => {
    const withContext = await Effect.runPromise(
      mcpToolPresentation(
        {
          type: "mcpToolCall",
          id: "call_1",
          server: "codex_apps",
          tool: "search_emails",
          status: "completed",
          arguments: { query: "invoice" },
          appContext: {
            connectorId: "connector_2128aebfecb84f64a069897515042a44",
            linkId: null,
            resourceUri: null,
            appName: "Gmail",
            actionName: "Search emails",
          },
          mcpAppUi: null,
          pluginId: null,
          readOnlyHint: true,
          result: null,
          error: null,
          durationMs: 120,
        },
        SAMPLE_APPS,
      ).pipe(Effect.provide(NodeCrypto.layer)),
    );
    NodeAssert.strictEqual(withContext.title, "Gmail: Search emails");
    NodeAssert.strictEqual(withContext.toolSource?.name, "Gmail");
    NodeAssert.deepStrictEqual(withContext.toolIcon, {
      _tag: "themed-logo",
      logoUrl: "https://cdn.example.com/gmail.png",
      logoUrlDark: "https://cdn.example.com/gmail-dark.png",
    });

    const prefixResolved = resolveCodexAppToolContext({
      server: "codex_apps",
      tool: "connector_76869538009648d5b282a4bb21c3d157_list_pull_requests",
      apps: SAMPLE_APPS,
    });
    NodeAssert.strictEqual(prefixResolved.serverDisplayName, "GitHub");
    NodeAssert.strictEqual(prefixResolved.title, "GitHub: list pull requests");

    const noDuplicate = resolveCodexAppToolContext({
      server: "codex_apps",
      tool: "gmail_search",
      appContext: {
        connectorId: "connector_2128aebfecb84f64a069897515042a44",
        appName: "Gmail",
        actionName: "Gmail search",
      },
      apps: SAMPLE_APPS,
    });
    NodeAssert.strictEqual(noDuplicate.title, "Gmail search");

    const plainMcp = resolveCodexAppToolContext({
      server: "linear",
      tool: "list_issues",
      apps: SAMPLE_APPS,
    });
    NodeAssert.strictEqual(plainMcp.serverName, "linear");
    NodeAssert.strictEqual(plainMcp.serverDisplayName, undefined);
    NodeAssert.strictEqual(plainMcp.title, undefined);
  });
});
