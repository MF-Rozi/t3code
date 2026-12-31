// @ts-nocheck -- throwaway e2e proof
import * as FS from "node:fs"; import * as P from "node:path"; import { out, sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts"; import * as W from "./e2eWs.ts"; import * as O from "./e2eOc.ts";
const here = import.meta.dirname, by = { createdBy: "user", creationSource: "web" };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const kill = async (a) => { const pid = a.state().pid; D.killTree(a); await K.until(() => !alive(pid), 10_000, "server gone"); await sleep(1000); };
/** Requests without an answer, the app killed, opened again, twice; the scripted agent logs each prompt and all it can see. */
export async function lost(V) {
  D.build(V); const root = D.tmp("lost"), home = P.join(root, "home"), proj = D.gitRepo(P.join(root, "acme")), T = {}; let a, ws;
  const Q = "write the report", H = "HISTORY hello", E = "HISTORY explain how to run tests";
  const cases = { "plain-lost": ["lose", H, Q], "contained-lost": ["lose", E, "run tests"], "thought-lost": ["think", H, Q], "plain-kept": ["keep", H, Q], "contained-kept": ["keep", E, "run tests"], "compacted-reply-and-piece": ["compact", H, Q], "compacted-piece-only": ["compact-piece", H, Q], "compacted-piece-as-thought": ["compact-thought", H, Q], "stopped-lost": ["lose", H, Q] };
  const modes = [...new Set(Object.values(cases).map((c) => c[0]))], dirs = Object.fromEntries(modes.map((m) => [m, P.join(root, m)])); for (const d of Object.values(dirs)) FS.mkdirSync(d, { recursive: true });
  const settings = { continueThreadsAfterServerUpdate: true, providerInstances: Object.fromEntries(modes.map((m) => [m, { driver: "acpRegistry", displayName: `Agent ${m}`, enabled: true, config: { source: "local", commandPath: process.execPath, commandArgs: [P.join(here, "e2eMem.mjs"), m, dirs[m]] } }])) };
  const silent = (on) => { for (const d of Object.values(dirs)) on ? FS.writeFileSync(P.join(d, "silent"), "") : FS.rmSync(P.join(d, "silent"), { force: true }); };
  const rec = (c) => { try { const all = FS.readFileSync(P.join(dirs[cases[c][0]], "prompts.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)), s = W.recs(home, "provider_threads", T[c]).map((x) => x.nativeThreadRef?.nativeId); return all.filter((x) => s.includes(x.session)); } catch { return []; } };
  const n = (t, x) => t.split(x).length - 1, has = (t, q) => n(t, q) - n(t, `explain how to ${q}`), sent = (c) => rec(c).reduce((k, x) => k + has(x.text, cases[c][2]), 0), holds = (c) => has(rec(c).at(-1)?.seen ?? "", cases[c][2]);
  const runList = (c) => W.recs(home, "runs", T[c]).sort((x, y) => x.ordinal - y.ordinal), runs = (c) => runList(c).map((r) => r.status).join(", ");
  const up = async () => { a = await D.launch(root, settings); a.page.setDefaultTimeout(12_000); await K.size(a, 1100, 720); };
  try {
    await up(); await a.onboarded(); await O.past(a.page); D.addProject(home, proj); const pid = W.projectId(home, proj); const link = async () => { ws = await W.connect(home, a.state().origin); }; await link(); const rpc = (p) => ws.call("orchestration.dispatchCommand", p);
    const send = (c, text) => rpc({ type: "message.dispatch", ...by, commandId: W.uid(), threadId: T[c], messageId: W.uid(), text, attachments: [], dispatchMode: { type: "start_immediately" } });
    await Promise.all(Object.keys(cases).map(async (c) => { const [i, first] = cases[c]; T[c] = W.uid(); await rpc({ type: "thread.create", ...by, commandId: W.uid(), threadId: T[c], projectId: pid, title: c.replaceAll("-", " "), titleRenamed: true, modelSelection: { instanceId: i, model: "default" }, runtimeMode: "full-access", interactionMode: "default", branch: null, worktreePath: null }); await send(c, first); await K.until(() => runs(c) === "completed", 60_000, `first answer ${c}: ${runs(c)}`); }));
    silent(true); for (const c in cases) await send(c, cases[c][2]); for (const c in cases) await K.until(() => rec(c).some((x) => x.silent), 30_000, `request at the agent ${c}`); await sleep(1500);
    await rpc({ type: "run.interrupt", commandId: W.uid(), threadId: T["stopped-lost"], runId: runList("stopped-lost").at(-1).id }); await sleep(2500); out(`${V} stopped before the restart: ${runs("stopped-lost")}`);
    for (const round of ["FIRST", "SECOND"]) {
      const had = Object.fromEntries(Object.keys(cases).map((c) => [c, rec(c).length])); ws.close(); await kill(a); silent(false); await up(); await Promise.all(Object.keys(cases).filter((c) => round === "FIRST" && c !== "stopped-lost").map((c) => K.until(() => rec(c).length > had[c], 45_000))); await sleep(round === "FIRST" ? 4000 : 8000); await link();
      if (round === "FIRST") { await send("stopped-lost", "and now something else"); await K.until(() => /completed$/.test(runs("stopped-lost")), 45_000, "message after the stopped one"); await sleep(1500); }
      for (const c in cases) { out(`${V} ${round} ${c}: T3 sent the request ${sent(c)} time(s), the agent's history holds it ${holds(c)} time(s) | new prompts ${JSON.stringify(rec(c).slice(had[c]).map((x) => x.text.replace(/\s+/g, " ").slice(-230)))} | turns ${runs(c)}`); if (round === "FIRST" && /^(plain-lost|contained-lost|compacted-reply)/.test(c)) { await a.go(`#/${a.environmentId}/${T[c]}`); await sleep(1500); await D.png(`${V}-${c}`, await a.page.screenshot()); } }
    }
    out(`${V} DONE`);
  } catch (e) { out(`${V} STOPPED ${String(e.stack ?? e).slice(0, 1200)}`); try { await D.png(`${V}-stopped`, await a.page.screenshot()); } catch {} } finally { try { D.killTree(a); } catch {} }
}
