// @ts-nocheck -- throwaway e2e proof: a thread written by the published t3@0.1.17, which stores failures without the "Claude Code:" prefix
import * as CP from "node:child_process"; import * as FS from "node:fs"; import * as P from "node:path"; import { out, sleep, freePort } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts"; import * as W from "./e2eWs.ts";
export async function write(home, settings, proj, words, version = "0.1.17") {
  const ud = P.join(home, "userdata"); FS.mkdirSync(ud, { recursive: true }); FS.writeFileSync(P.join(ud, "settings.json"), JSON.stringify(settings));
  const bins = await K.npmInstall(`t3@${version}`), bin = P.join(bins, "..", "t3", "bin", "t3.mjs"), port = await freePort(), env = D.cleanEnv({ T3CODE_DISABLE_AUTO_UPDATE: "true" });
  const cli = (...a) => { const r = CP.spawnSync(process.execPath, [bin, ...a, "--base-dir", home], { encoding: "utf8", env, cwd: P.dirname(home), timeout: 240_000 }); return r; };
  out(`old app says ${cli("--version").stdout?.trim().slice(0, 80)}`);
  let t = ""; const c = CP.spawn(process.execPath, [bin, "serve", "--base-dir", home, "--host", "127.0.0.1", "--port", String(port), "--no-browser"], { env, cwd: P.dirname(home), stdio: ["ignore", "pipe", "pipe"] }); c.stdout.on("data", (d) => (t += d)); c.stderr.on("data", (d) => (t += d));
  const rt = P.join(ud, "server-runtime.json"); await K.until(() => FS.existsSync(rt), 180_000, `old server ${t.slice(-600)}`); await sleep(3000); const origin = JSON.parse(FS.readFileSync(rt, "utf8")).origin;
  try {
    const p = cli("project", "add", proj); if (p.status) throw new Error("old project add: " + p.stdout + p.stderr); const pid = W.projectId(home, proj), ws = await W.connect(home, origin, () => cli("pair")), id = W.uid(), by = { createdBy: "user", creationSource: "web" }, model = { instanceId: "claudeAgent", model: "claude-haiku-5-5" };
    await ws.call("orchestration.dispatchCommand", { type: "thread.create", ...by, commandId: W.uid(), threadId: id, projectId: pid, title: "Old thread", titleRenamed: true, modelSelection: model, runtimeMode: "full-access", interactionMode: "default", branch: null, worktreePath: null });
    const runs = () => W.recs(home, "runs", id).sort((a, b) => a.ordinal - b.ordinal).map((r) => r.status);
    for (let i = 1; i <= 10; i++) { await ws.call("orchestration.dispatchCommand", { type: "message.dispatch", ...by, commandId: W.uid(), threadId: id, messageId: W.uid(), text: `Step ${i}: ${i === 1 ? "Use CSV only for every export. " : ""}The code word of step ${i} is ${words[i - 1]}.`, attachments: [], dispatchMode: { type: "start_immediately" }, modelSelection: model }); await K.until(() => runs().length === i && /completed|failed|interrupted/.test(runs().at(-1)), 90_000, `old step ${i}, ${runs()}`); await sleep(300); }
    ws.close(); const errs = W.recs(home, "turn_items", id).filter((x) => x.type === "error"); out(`old thread runs ${runs().join(",")} | ${errs.length} stored failures, first begins ${JSON.stringify(String(errs[0]?.failure?.message ?? errs[0]?.message ?? JSON.stringify(errs[0] ?? null)).slice(0, 90))}`); return id;
  } finally { CP.spawnSync("taskkill", ["/pid", String(c.pid), "/T", "/F"]); await sleep(2500); }
}
