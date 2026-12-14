import {
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@t3tools/contracts";
import { CHATGPT_USAGE_URL } from "@t3tools/shared/usageLimits";
import { describe, expect, it } from "vite-plus/test";

import "~/index.css";

import { render } from "../../../test/render";
import { UsageLimitsSection } from "./UsageLimitsPooled";

const checkedAt = "2026-10-25T16:00:00.000Z";

function managedChatGpt(instanceId: string, displayName: string): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make(instanceId),
    driver: ProviderDriverKind.make("codex"),
    displayName,
    enabled: true,
    installed: true,
    version: "0.164.0",
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt,
    models: [],
    slashCommands: [],
    skills: [],
    usageLimits: {
      checkedAt,
      windows: [],
      unavailable: { reason: "unsupported", message: "Track usage in ChatGPT." },
      externalUsage: { label: "ChatGPT usage", url: CHATGPT_USAGE_URL },
    },
  };
}

describe("UsageLimitsSection ChatGPT usage card", () => {
  it("names the managed connections it covers", async () => {
    const presentations = new Map([
      [
        EnvironmentId.make("desk"),
        {
          entry: { target: { label: "Desk" } },
          serverConfig: {
            providers: [
              managedChatGpt("chatgpt_work", "ChatGPT Work"),
              managedChatGpt("chatgpt_personal", "ChatGPT Personal"),
            ],
          },
        },
      ],
    ]);
    await using screen = await render(
      <UsageLimitsSection presentations={presentations} now={Date.parse(checkedAt)} />,
    );

    await expect
      .element(screen.getByText("ChatGPT Work on Desk, ChatGPT Personal on Desk"))
      .toBeVisible();
    await expect
      .element(
        screen.getByText(
          "T3 Code cannot show limits for ChatGPT connections. View your usage in ChatGPT, or use a Codex CLI subscription login to see limits here.",
        ),
      )
      .toBeVisible();
  });
});

describe("UsageLimitsSection partial allowance retention", () => {
  it("shows a partially reported Claude allowance until its reset alongside the failed-read notice", async () => {
    const resetsAt = "2026-10-25T17:00:00.000Z";
    const claude: ServerProvider = {
      ...managedChatGpt("claude-work", "Work"),
      driver: ProviderDriverKind.make("claudeAgent"),
      usageLimits: {
        checkedAt,
        windows: [{ id: "seven_day", label: "Weekly", kind: "weekly", usedPercent: 37, resetsAt }],
        unavailable: { reason: "probeFailed", message: "Usage read timed out." },
      },
    };
    const presentations = new Map([
      [
        EnvironmentId.make("desk"),
        { entry: { target: { label: "Desk" } }, serverConfig: { providers: [claude] } },
      ],
    ]);
    await using screen = await render(
      <UsageLimitsSection presentations={presentations} now={Date.parse(checkedAt)} />,
    );
    await expect.element(screen.getByText("63% left", { exact: true }).first()).toBeVisible();
    await expect.element(screen.getByText("Work: Usage read timed out.")).toBeVisible();
    await screen.rerender(
      <UsageLimitsSection presentations={presentations} now={Date.parse(resetsAt)} />,
    );
    await expect.element(screen.getByText("63% left", { exact: true })).not.toBeInTheDocument();
    await expect.element(screen.getByText("Work: Usage read timed out.")).toBeVisible();
  });
});
