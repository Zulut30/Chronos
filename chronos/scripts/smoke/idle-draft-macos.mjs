import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { prepareIdleDraft, readIdleDraft, verifyResume } from "./idle-draft.mjs";

function processes(rootPid) {
  const rows = new Map();
  const table = execFileSync("ps", ["-Aww", "-o", "pid=,ppid=,command="], { encoding: "utf8" });
  for (const line of table.trimEnd().split("\n")) {
    const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    assert.ok(match, "Unexpected BSD process row");
    const [, pid, parent, command] = match;
    rows.set(+pid, { parent: +parent, gpu: command.includes("--type=gpu-process") });
  }
  assert.ok(rows.has(rootPid), "Launched Chronos process exited");
  const tree = new Map();
  for (const [pid, row] of rows) {
    let ancestor = pid;
    while (ancestor && ancestor !== rootPid) ancestor = rows.get(ancestor)?.parent;
    if (ancestor === rootPid) tree.set(pid, row);
  }
  assert.ok([...tree.values()].some(row => row.gpu), "GPU process missing from launched tree");
  return tree;
}

function sample(rootPid, helper) {
  // A short-lived child can exit between enumeration and accounting. Repeat only
  // that endpoint read when the PID list changed, keeping the whole timed interval.
  for (let attempt = 0; attempt < 4; attempt++) {
    const tree = processes(rootPid);
    const ids = [...tree.keys()].sort((a, b) => a - b);
    let output, failure;
    try { output = execFileSync(helper, ids.map(String), { encoding: "utf8" }); }
    catch (error) { failure = error; }
    const current = processes(rootPid);
    if (ids.length !== current.size || ids.some(id => !current.has(id))) continue;
    if (failure) throw failure;
    let total = 0, gpu = 0;
    const gpuIds = [];
    for (const line of output.trim().split("\n")) {
      const [id, seconds] = line.split(" ").map(Number);
      assert.ok(tree.has(id) && Number.isFinite(seconds));
      total += seconds;
      if (tree.get(id).gpu) { gpu += seconds; gpuIds.push(id); }
    }
    return { total, gpu, gpuIds };
  }
  throw Error("Could not read one consistent snapshot of the launched macOS process tree");
}

export async function measureMacDraft(client, pid) {
  const helper = join(process.env.RUNNER_TEMP, "chronos-process-cpu");
  const probe = (action, arg) => client.probe(action, arg);
  const send = (method, params) => client.send(method, params);
  const timeOrigin = async () => (await send("Runtime.evaluate", {
    expression: "performance.timeOrigin", returnByValue: true,
  })).result.value;
  const previous = await timeOrigin();
  await send("Page.reload");
  const deadline = Date.now() + 15000;
  while (await timeOrigin() === previous) {
    assert.ok(Date.now() < deadline, "Could not clear screenshot animation overrides");
    await sleep(100);
  }
  await prepareIdleDraft(probe, send);
  await sleep(16000);
  const motionStart = await readIdleDraft(probe, true);
  const before = sample(pid, helper);
  const start = performance.now();
  await sleep(30000);
  const after = sample(pid, helper);
  const seconds = (performance.now() - start) / 1000;
  assert.deepEqual(after.gpuIds, before.gpuIds, "GPU process changed while sampling");
  assert.ok(after.total >= before.total && after.gpu >= before.gpu, "Cumulative CPU time decreased");
  await verifyResume(probe, send, motionStart, await readIdleDraft(probe, true));
  return { seconds, totalCpuPct: (after.total - before.total) * 100 / seconds,
    gpuCpuPct: (after.gpu - before.gpu) * 100 / seconds };
}
