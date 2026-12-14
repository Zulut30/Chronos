// oxlint-disable effecttsgo/node-builtin-import -- This regression uses a private loopback HTTP fixture.
import * as NodeHttp from "node:http";
import type * as NodeNet from "node:net";
import { expect, it, vi } from "vite-plus/test";
import { isolateRehearsalRequests } from "./SwitchRehearsal.ts";
import { rehearsalOffset } from "./ServiceOrigins.ts";

const fixture = vi.hoisted(() => ({
  services: [{ port: 0 }],
  handle: vi.fn<(scheme: string, handler: (request: Request) => Promise<Response>) => void>(),
  onBeforeRequest: vi.fn(),
  fetch: vi.fn(() => Promise.reject(new Error("Chromium rejected the cross-port HTML response"))),
}));
// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- Electron session and sidecar ports are mocked for this isolated loopback test.
vi.mock("./Sidecars.ts", () => ({ services: fixture.services }));
// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- Electron session and sidecar ports are mocked for this isolated loopback test.
vi.mock("electron", () => ({
  session: { defaultSession: {
    protocol: { handle: fixture.handle }, webRequest: { onBeforeRequest: fixture.onBeforeRequest },
    fetch: fixture.fetch,
  } },
}));

it("serves the skills iframe as HTML from its private port and never follows redirects or writes", async () => {
  const requests: string[] = [];
  const server = NodeHttp.createServer((req, res) => {
    requests.push(req.method + " " + req.url);
    expect(req.headers.origin).toBe("t3code://app");
    if (req.url === "/redirect") res.writeHead(302, { Location: "/unexpected" });
    else res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<main>Skills</main>");
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  try {
    const port = (server.address() as NodeNet.AddressInfo).port - rehearsalOffset;
    fixture.services[0]!.port = port;
    isolateRehearsalRequests("28531");
    const handler = fixture.handle.mock.calls[0]![1];
    const origin = `http://127.0.0.1:${port}`;
    const page = await handler(new Request(origin, { headers: { Accept: "text/html" } }));
    expect(page.headers.get("Content-Type")).toBe("text/html");
    expect(await page.text()).toBe("<main>Skills</main>");
    const head = await handler(new Request(origin, { method: "HEAD" }));
    expect(head.status).toBe(200);
    expect(head.body).toBeNull();
    expect((await handler(new Request(origin + "/redirect"))).status).toBe(302);
    expect((await handler(new Request(origin, { method: "POST" }))).type).toBe("error");
    expect((await handler(new Request("https://example.invalid/"))).type).toBe("error");
    expect(requests).toEqual(["GET /", "HEAD /", "GET /redirect"]);
    expect(fixture.fetch).not.toHaveBeenCalled();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
  }
});
