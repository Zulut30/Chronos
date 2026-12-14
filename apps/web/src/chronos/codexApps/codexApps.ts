import type { ServerProviderApp } from "@t3tools/contracts";
import labels from "../../../../../chronos/l10n/codex-chatgpt-apps.json";

export interface CodexAppsCopy {
  readonly settingTitle: string;
  readonly settingDescription: string;
  readonly composerBadge: string;
  readonly composerFallbackDescription: string;
}

export function codexAppsCopy(locale: string): CodexAppsCopy {
  return locale.startsWith("ru") ? labels.ru : labels.en;
}

export function localizeCodexAppsField<
  Field extends {
    readonly key: string;
    readonly label: string;
    readonly description?: string | undefined;
  },
>(field: Field, locale: string): Field {
  if (field.key !== "chatGptApps") return field;
  const copy = codexAppsCopy(locale);
  return {
    ...field,
    label: copy.settingTitle,
    description: copy.settingDescription,
  };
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

export function searchProviderApps(
  apps: ReadonlyArray<ServerProviderApp> | undefined,
  query: string,
): ReadonlyArray<ServerProviderApp> {
  if (!apps || apps.length === 0) return [];
  const normalized = query.trim().toLowerCase();
  if (normalized.length === 0) return apps;
  const scored: Array<{ readonly app: ServerProviderApp; readonly rank: number }> = [];
  for (const app of apps) {
    const name = app.name.toLowerCase();
    const slug = codexAppMentionSlug(app.name, app.id);
    const description = app.description?.toLowerCase() ?? "";
    let rank: number | null = null;
    if (name === normalized || slug === normalized) rank = 0;
    else if (name.startsWith(normalized) || slug.startsWith(normalized)) rank = 1;
    else if (name.includes(normalized) || slug.includes(normalized)) rank = 2;
    else if (description.includes(normalized)) rank = 3;
    if (rank !== null) scored.push({ app, rank });
  }
  return scored
    .toSorted((left, right) => left.rank - right.rank || left.app.name.localeCompare(right.app.name))
    .map((entry) => entry.app);
}
