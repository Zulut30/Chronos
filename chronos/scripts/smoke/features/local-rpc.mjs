import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

// Use the packaged CLI to authorize the fixture against its own disposable profile.
export async function withLocalSmokeRpc(executable, profile, run) {
  assert.equal(process.env.RUNNER_ENVIRONMENT, "github-hosted");
  assert.ok(["chronos-home", "settings-profile"].includes(profile));
  const home = resolve(process.env.RUNNER_TEMP, profile);
  assert.equal(resolve(process.env.CHRONOS_HOME), home);
  const { origin } = JSON.parse(readFileSync(join(home, "userdata", "server-runtime.json"), "utf8"));
  const endpoint = new URL(origin);
  assert.equal(endpoint.protocol, "http:");
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(endpoint.hostname));
  const entry = process.platform === "win32"
    ? join(dirname(executable), "resources/server.asar/apps/server/dist/bin.mjs")
    : join(dirname(executable), "../Resources/app.asar/apps/server/dist/bin.mjs");
  const token = execFileSync(executable, [entry, "auth", "session", "issue", "--base-dir", home,
    "--token-only", "--label", "desktop-smoke", "--ttl", "5m",
    "--scope", "orchestration:read", "--scope", "orchestration:operate"], {
    encoding: "utf8", windowsHide: true, timeout: 30000,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", T3CODE_HOME: home },
  }).trim();
  const response = await fetch(new URL("/api/auth/websocket-ticket/rpc", endpoint), {
    method: "POST", headers: { authorization: "Bearer " + token }, redirect: "error",
  });
  assert.equal(response.status, 200, "Smoke RPC ticket");
  const { ticket } = await response.json();
  endpoint.protocol = "ws:";
  endpoint.pathname = "/ws";
  endpoint.search = new URLSearchParams({ orchestrationProtocol: "2", wsTicket: ticket }).toString();
  const { rpcClient } = await import("../../bench/client.mjs");
  const client = await rpcClient(endpoint);
  try { return await run(client.call); }
  finally { client.close(); }
}
