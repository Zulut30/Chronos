import type { ServerProviderApp } from "@t3tools/contracts";
import { normalizeMcpHttpUrl, normalizeMcpText } from "@t3tools/provider-core/server/mcpToolPresentation";
import { SKILL_MENTION_PATTERN } from "@t3tools/shared/composerInlineTokens";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as CodexClient from "effect-codex-app-server/client";
import type * as CodexSchema from "effect-codex-app-server/schema";

const CODEX_APPS_PROBE_TIMEOUT_MS = 3_000;
const CODEX_APPS_READ_LIMIT = 100;
const CODEX_APPS_SERVER_NAME = "codex_apps";

export function codexChatGptAppsFeatureArgs(enabled: boolean): ReadonlyArray<string> {
  const value = enabled ? "true" : "false";
  return [
    "-c",
    `features.apps=${value}`,
    "-c",
    `features.plugins=${value}`,
    "-c",
    `features.connectors=${value}`,
  ];
}

export function codexAppMentionSlug(name: string, fallbackId?: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
  if (slug.length > 0 && /[a-z]/u.test(slug)) {
    return slug;
  }
  const fallback = (fallbackId ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
  return fallback.length > 0 && /[a-z]/u.test(fallback) ? fallback : "app";
}

export interface CodexAppMentionInput {
  readonly type: "mention";
  readonly name: string;
  readonly path: string;
}

export function extractCodexAppMentions(
  text: string,
  apps: ReadonlyArray<ServerProviderApp>,
): ReadonlyArray<CodexAppMentionInput> {
  if (text.length === 0 || apps.length === 0) return [];
  const byToken = new Map<string, ServerProviderApp>();
  for (const app of apps) {
    const slug = codexAppMentionSlug(app.name, app.id);
    if (!byToken.has(slug)) byToken.set(slug, app);
    const idKey = app.id.trim().toLowerCase();
    if (idKey.length > 0 && !byToken.has(idKey)) byToken.set(idKey, app);
  }
  const seenIds = new Set<string>();
  const mentions: Array<CodexAppMentionInput> = [];
  for (const match of text.matchAll(SKILL_MENTION_PATTERN)) {
    const token = match[2]?.toLowerCase();
    if (!token) continue;
    const app = byToken.get(token);
    if (!app || seenIds.has(app.id)) continue;
    seenIds.add(app.id);
    mentions.push({
      type: "mention",
      name: app.name,
      path: `app://${app.id}`,
    });
  }
  return mentions;
}

const withBoundedDeadline = Effect.fnUntraced(function* <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  deadlineMs: number,
  timeoutMs = CODEX_APPS_PROBE_TIMEOUT_MS,
) {
  const remainingMs = Math.min(timeoutMs, deadlineMs - DateTime.toEpochMillis(yield* DateTime.now));
  if (remainingMs <= 0) return undefined;
  return yield* effect.pipe(
    Effect.timeoutOption(Duration.millis(remainingMs)),
    Effect.map(Option.getOrUndefined),
  );
});

export function parseCodexInstalledApps(
  installed: CodexSchema.V2AppsInstalledResponse,
  metadata?: CodexSchema.V2AppsReadResponse,
): ReadonlyArray<ServerProviderApp> {
  const metadataById = new Map(
    (metadata?.apps ?? []).map((entry) => [entry.id, entry] as const),
  );
  const result: Array<ServerProviderApp> = [];
  const seenIds = new Set<string>();
  for (const entry of installed.apps) {
    if (!entry.enabled || !entry.callable) continue;
    const id = entry.id.trim();
    if (id.length === 0 || seenIds.has(id)) continue;
    seenIds.add(id);
    const info = metadataById.get(id);
    const name = normalizeMcpText(info?.name) ?? normalizeMcpText(entry.runtimeName) ?? id;
    const description = normalizeMcpText(info?.description, 280);
    const iconUrl = normalizeMcpHttpUrl(info?.iconUrl);
    const iconUrlDark = normalizeMcpHttpUrl(info?.iconUrlDark);
    result.push({
      id,
      name,
      ...(description ? { description } : {}),
      ...(iconUrl ? { iconUrl } : {}),
      ...(iconUrlDark ? { iconUrlDark } : {}),
    });
  }
  return result.toSorted((left, right) => left.name.localeCompare(right.name));
}

export const probeCodexInstalledApps = Effect.fn("CodexChatGptApps.probeInstalledApps")(function* (input: {
  readonly client: Pick<CodexClient.CodexAppServerClient["Service"], "request">;
  readonly enabled: boolean;
  readonly deadlineMs: number;
}): Effect.fn.Return<ReadonlyArray<ServerProviderApp>> {
  if (!input.enabled) return [];
  const installed = yield* withBoundedDeadline(
    input.client.request("app/installed", {}),
    input.deadlineMs,
  ).pipe(
    Effect.catch((cause) =>
      Effect.logDebug("Codex app/installed probe failed.", { cause }).pipe(Effect.as(undefined)),
    ),
  );
  if (!installed) return [];
  const callableIds = installed.apps
    .filter((entry) => entry.enabled && entry.callable && entry.id.trim().length > 0)
    .map((entry) => entry.id.trim())
    .slice(0, CODEX_APPS_READ_LIMIT);
  if (callableIds.length === 0) return [];
  const metadata = yield* withBoundedDeadline(
    input.client.request("app/read", { appIds: callableIds, includeTools: false }),
    input.deadlineMs,
  ).pipe(
    Effect.catch((cause) =>
      Effect.logDebug("Codex app/read probe failed.", { cause }).pipe(Effect.as(undefined)),
    ),
  );
  return parseCodexInstalledApps(installed, metadata);
});

function stripAppPrefixFromToolName(toolName: string, prefixes: ReadonlyArray<string>): string {
  const lower = toolName.toLowerCase();
  for (const prefix of prefixes) {
    const normalized = prefix.trim().toLowerCase();
    if (!normalized) continue;
    for (const separator of ["__", "_", ".", "/"]) {
      const candidate = `${normalized}${separator}`;
      if (lower.startsWith(candidate) && toolName.length > candidate.length) {
        return toolName.slice(candidate.length);
      }
    }
  }
  return toolName;
}

function formatAppActionTitle(appName: string | undefined, rawAction: string | undefined): string | undefined {
  const action = normalizeMcpText(rawAction);
  if (!appName) return action;
  if (!action) return appName;
  const lowerApp = appName.toLowerCase();
  const lowerAction = action.toLowerCase();
  if (
    lowerAction === lowerApp ||
    lowerAction.startsWith(`${lowerApp} `) ||
    lowerAction.startsWith(`${lowerApp}:`) ||
    lowerAction.startsWith(`${lowerApp}·`) ||
    lowerAction.startsWith(`${lowerApp} ·`)
  ) {
    return action;
  }
  return `${appName}: ${action}`;
}

export interface ResolvedCodexAppToolContext {
  readonly serverName: string;
  readonly serverDisplayName?: string | undefined;
  readonly title?: string | undefined;
  readonly iconUrl?: string | undefined;
  readonly iconUrlDark?: string | undefined;
}

export function resolveCodexAppToolContext(input: {
  readonly server: string;
  readonly tool: string;
  readonly appContext?: {
    readonly connectorId?: unknown;
    readonly appName?: unknown;
    readonly actionName?: unknown;
  } | undefined;
  readonly apps?: ReadonlyArray<ServerProviderApp> | undefined;
}): ResolvedCodexAppToolContext {
  const apps = input.apps ?? [];
  const contextConnectorId = normalizeMcpText(input.appContext?.connectorId, 512);
  let matchedApp =
    contextConnectorId !== undefined
      ? apps.find((candidate) => candidate.id === contextConnectorId)
      : undefined;

  if (!matchedApp && input.server === CODEX_APPS_SERVER_NAME && apps.length > 0) {
    const lowerTool = input.tool.toLowerCase();
    matchedApp = apps
      .toSorted((left, right) => right.id.length - left.id.length)
      .find((candidate) => {
        const idLower = candidate.id.toLowerCase();
        const slugLower = codexAppMentionSlug(candidate.name, candidate.id);
        return (
          lowerTool.startsWith(`${idLower}_`) ||
          lowerTool.startsWith(`${idLower}.`) ||
          lowerTool.startsWith(`${slugLower}_`) ||
          lowerTool.startsWith(`${slugLower.replace(/-/gu, "_")}_`)
        );
      });
  }

  const connectorId = contextConnectorId ?? matchedApp?.id;
  const isChatGptApp = connectorId !== undefined || input.server === CODEX_APPS_SERVER_NAME;
  const appName = normalizeMcpText(input.appContext?.appName) ?? matchedApp?.name;
  const contextAction = normalizeMcpText(input.appContext?.actionName);

  if (!isChatGptApp) {
    return {
      serverName: input.server,
      ...(appName ? { serverDisplayName: appName } : {}),
      ...(contextAction ? { title: contextAction } : {}),
    };
  }

  const strippedTool = stripAppPrefixFromToolName(
    input.tool,
    [
      connectorId ?? "",
      matchedApp ? codexAppMentionSlug(matchedApp.name, matchedApp.id) : "",
      matchedApp ? codexAppMentionSlug(matchedApp.name, matchedApp.id).replace(/-/gu, "_") : "",
    ].filter(Boolean),
  );
  const readableAction = contextAction ?? normalizeMcpText(strippedTool.replace(/[_-]+/gu, " "));
  const title = formatAppActionTitle(appName, readableAction);

  return {
    serverName: connectorId ?? input.server,
    ...(appName ? { serverDisplayName: appName } : {}),
    ...(title ? { title } : {}),
    ...(matchedApp?.iconUrl ? { iconUrl: matchedApp.iconUrl } : {}),
    ...(matchedApp?.iconUrlDark ? { iconUrlDark: matchedApp.iconUrlDark } : {}),
  };
}
