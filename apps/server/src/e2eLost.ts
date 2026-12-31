// @ts-nocheck -- throwaway e2e proof
import * as CP from "node:child_process"; import * as FS from "node:fs"; import * as P from "node:path";
import { out, sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts"; import * as W from "./e2eWs.ts";
const L = D.LABEL, MODEL = "local/deepseek/deepseek-v4.1-flash", LIVE = ["preparing", "starting", "running", "waiting", "pending"];
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
/** SIGKILL for the app and everything below it, the app first so that it restarts nothing. */
const killAll = (root) => { const ps = CP.spawnSync("ps", ["-axo", "pid=,ppid="], { encoding: "utf8" }).stdout.trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number)), ids = [root]; for (const id of ids) for (const [p, pp] of ps) if (pp === id) ids.push(p); for (const id of ids) try { process.kill(id, "SIGKILL"); } catch {} return ids.length; };
export async function rig() {
  D.os(); W.dropGitEnv(); const root = D.tmp("lost"), f = (n) => P.join(root, n), log = f("model.log"), hold = f("hold"), ran = f("ran.txt"), prof = f("profile"); FS.mkdirSync(f("cc")); FS.mkdirSync(P.join(prof, ".commandcode"), { recursive: true }); FS.writeFileSync(log, "");
  const npm = new Promise((res, no) => CP.spawn("npm", ["install", "--no-audit", "--no-fund", "--prefix", f("cc"), "command-code@1.100.1"], { env: D.cleanEnv(), stdio: "ignore" }).on("exit", (c) => (c ? no(new Error("npm " + c)) : res())));
  const [, oc] = await Promise.all([npm, K.npmExe("https://registry.npmjs.org/opencode-darwin-arm64/-/opencode-darwin-arm64-1.19.6.tgz", "opencode")]); const entry = P.join(f("cc"), "node_modules", "command-code", "dist", "index.mjs");
  const stand = CP.spawn(process.execPath, [P.join(import.meta.dirname, "e2eStand.mjs"), f("port"), log, hold, ran], { stdio: "inherit", env: D.cleanEnv() }); await D.until(() => FS.existsSync(f("port")), 15_000, "stand-in"); const url = `http://127.0.0.1:${FS.readFileSync(f("port"), "utf8")}`;
  FS.writeFileSync(P.join(prof, ".commandcode", "providers.json"), JSON.stringify({ provider: { local: { baseURL: `${url}/cc/v1`, apiKey: false, models: { "deepseek/deepseek-v4.1-flash": { contextWindow: 128000 } } } } }));
  const env = { HOME: prof, CMD_LOCAL_ONLY: "1", COMMAND_CODE_API_KEY: "placeholder", XDG_DATA_HOME: f("xdg"), OPENCODE_CONFIG_CONTENT: JSON.stringify({ model: "brk/x", autoupdate: false, provider: { brk: { npm: "@ai-sdk/openai-compatible", name: "Scripted", options: { baseURL: `${url}/oc/v1`, apiKey: "placeholder" }, models: { x: { name: "X", limit: { context: 100000, output: 4000 } } } } } }) };
  out(`${L} command code ${D.sh(process.execPath, [entry, "--version"], { env: D.cleanEnv(env) }).trim()}`);
  const q = (s) => `'${s}'`, wrap = (n, ...cmd) => { const p = f(n); FS.writeFileSync(p, `#!/bin/sh\n${Object.entries(env).map(([k, v]) => `export ${k}=${q(v)}`).join("\n")}\nexec ${cmd.map(q).join(" ")} "$@"\n`, { mode: 0o755 }); return p; };
  const ccw = wrap("command-code.sh", process.execPath, entry), ocw = wrap("opencode.sh", oc);
  const local = (displayName, commandPath, commandArgs) => ({ driver: "acpRegistry", displayName, enabled: true, config: { source: "local", commandPath, commandArgs } });
  const settings = { continueThreadsAfterServerUpdate: true, providerInstances: { ...D.acp(), cc: local("Command Code", ccw, ["acp", "--local-only"]), oc: local("OpenCode over ACP", ocw, ["acp"]) } };
  const proj = D.gitRepo(f("acme")), home = f("home"), T = {}, by = { createdBy: "user", creationSource: "web" }; D.build(L); let a, page, ws, pid;
  const up = async () => { a = await D.launch(root, settings); page = a.page; if (!pid) { await D.client(page, { followUpBehavior: "queue" }); await a.onboarded(); D.addProject(home, proj); pid = W.projectId(home, proj); } ws = await W.connect(home, a.state().origin); };
  const lines = () => FS.readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.main), runs = (c) => W.recs(home, "runs", T[c]).sort((x, y) => x.ordinal - y.ordinal);
  const x = { root, ran, lines, get page() { return page; }, up, hold: (on) => (on ? FS.writeFileSync(hold, "1") : FS.rmSync(hold, { force: true })),
    rpc: (p) => ws.call("orchestration.dispatchCommand", p), open: (c) => a.go(`#/${a.environmentId}/${T[c]}`),
    create: async (c, inst, title) => { T[c] = W.uid(); await x.rpc({ type: "thread.create", ...by, commandId: W.uid(), threadId: T[c], projectId: pid, title, titleRenamed: true, modelSelection: { instanceId: inst, model: { cc: MODEL, oc: "default", e2e: "reply-1" }[inst] }, runtimeMode: "full-access", interactionMode: "default", branch: null, worktreePath: null }); },
    send: async (c, text, mode = "start_immediately", image, modelSelection) => { let attachments = []; if (image) { const u = await ws.call("attachments.createUploadUrl", { type: "image", name: "pic.png", mimeType: "image/png", sizeBytes: PNG.length }), r = await fetch(a.state().origin + u.relativeUrl, { method: "POST", body: PNG, headers: { "content-type": "image/png" } }); if (!r.ok) throw new Error("upload " + r.status); attachments = [{ type: "image", id: u.attachmentId, name: "pic.png", mimeType: "image/png", sizeBytes: PNG.length }]; } await x.rpc({ type: "message.dispatch", ...by, commandId: W.uid(), threadId: T[c], messageId: W.uid(), text, attachments, dispatchMode: { type: mode }, ...(modelSelection ? { modelSelection } : {}) }); },
    type: async (c, m) => { await x.open(c); await K.say(page, m); await sleep(900); },
    switchTo: (c) => { const r = D.deskCli(home, ["thread", "configure", T[c], "--project", proj, "--provider", "cc", "--model", MODEL]); out(`${L} switch ${r.status} ${(r.stdout + r.stderr).trim().slice(0, 160)}`); },
    CC: { instanceId: "cc", model: MODEL }, items: (c) => W.recs(home, "turn_items", T[c]).sort((a, b) => a.ordinal - b.ordinal).slice(-6).map((i) => `${i.type} ${i.status ?? ""} ${String(i.failure?.message ?? i.text ?? i.message ?? "").slice(0, 80)}`), log: () => a.log(),
    settle: (c, ms = 45_000) => D.until(() => !runs(c).some((r) => LIVE.includes(r.status)), ms),
    reached: (m, ok = (r) => r.silent || r.partial) => D.until(() => lines().some((r) => ok(r) && r.users.at(-1)?.split("+").includes(m)), 60_000, `request ${m} at the model`),
    view: (c) => { const ms = new Map(W.recs(home, "messages", T[c]).map((m) => [m.id, m.text])); return runs(c).map((r) => `${/ASK-(\w+)/.exec(ms.get(r.userMessageId))?.[1] ?? String(ms.get(r.userMessageId)).slice(0, 24)}=${r.status}${r.queueHeld ? "(held)" : ""}`).join(" | "); },
    report: (what, cs, n) => { const got = lines().slice(n); for (const c of cs) out(`${L} RESULT ${what} ${c}: model got ${JSON.stringify(got.filter((r) => r.users.some((u) => u.includes(c))).map((r) => `[${r.users.join(" > ")}]${r.images ? ` ${r.images} image` : ""}${r.silent ? " (no answer)" : ""}`))} || ${x.view(c)}`); const rest = got.filter((r) => !cs.some((c) => r.users.some((u) => u.includes(c)))); if (rest.length) out(`${L} RESULT ${what} other requests ${JSON.stringify(rest.map((r) => `${r.via} [${r.users.join(" > ")}]`))}`); },
    shot: async (c, n) => { await x.open(c); await sleep(1200); await D.shot(page, n); },
    stop: async (kill) => { ws.close(); if (kill) out(`${L} killed ${killAll(a.app.process().pid)} processes`); else await a.close(); await sleep(2500); },
    end: async () => { try { await x.stop(true); } finally { stand.kill(); } } };
  await up(); return x;
}
export const part = (x, n, f) => D.part(x.page, n, f).then(() => out(`${L} part ${n} over`));
export { out, sleep, L, FS };
