// @ts-nocheck -- throwaway e2e proof: what the next provider gets after repeated errors, packaged Windows desktop app
import * as cp from "node:child_process"; import fs from "node:fs"; import * as P from "node:path"; import { DatabaseSync } from "node:sqlite"; import { it } from "vite-plus/test";
import { out, sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts"; import * as M from "./e2eMore.ts"; import * as W from "./e2eWs.ts"; import * as O2 from "./e2eOc.ts"; import * as Old from "./e2eOld.ts";
const [L, mode = "installed"] = K.LABEL.split("-"), log = (...a) => out(`${L} ${a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")}`);
const until = async (f, ms = 30000, what = "") => { const t = Date.now(); while (Date.now() - t < ms) { const v = await Promise.resolve().then(f).catch(() => null); if (v) return v; await sleep(100); } if (what) throw new Error("timed out: " + what); return null; };
/** Real package of this revision, driven over its debugging port. */
async function installed(root, settings, extra) {
  const T = "C:\\e2etmp"; fs.mkdirSync(T, { recursive: true }); const r = cp.spawnSync("vp run dist:desktop:win:x64", { shell: true, cwd: D.repo, env: D.cleanEnv({ TEMP: T, TMP: T, T3CODE_DESKTOP_KEEP_STAGE: "true", CSC_IDENTITY_AUTO_DISCOVERY: "false" }), encoding: "utf8", maxBuffer: 1 << 28 }); log("packaging exit", r.status, r.status ? String(r.stdout + r.stderr).slice(-300).replace(/\s+/g, " ") : "");
  const all = String(r.stdout + r.stderr); log("packaging said", all.split("\n").filter((l) => /error|expected|at most|fail/i.test(l)).slice(-6).join(" | ").replace(/\s+/g, " ").slice(0, 1200));
  const un = fs.readdirSync(T, { recursive: true }).map(String).find((x) => /[\\/]win-unpacked$/.test(x)), dir = P.join(T, un), exe = fs.readdirSync(dir).find((f) => /^T3 Code.*\.exe$/i.test(f)); log("packaged app", exe, fs.existsSync(P.join(dir, "resources", "app.asar")) ? "with app.asar" : "without app.asar");
  const home = P.join(root, "home"), ud = P.join(home, "userdata"), rt = P.join(ud, "server-runtime.json"); for (const d of [ud, P.join(root, "r"), P.join(root, "l")]) fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(P.join(ud, "settings.json"), JSON.stringify(settings));
  let t = ""; const c = cp.spawn(P.join(dir, exe), ["--remote-debugging-port=0"], { cwd: dir, env: D.cleanEnv({ T3CODE_HOME: home, T3CODE_DISABLE_AUTO_UPDATE: "true", APPDATA: P.join(root, "r"), LOCALAPPDATA: P.join(root, "l"), ...extra }) }); c.stdout.on("data", (d) => (t += d)); c.stderr.on("data", (d) => (t += d));
  const ws = await until(() => /DevTools listening on (ws:\S+)/.exec(t)?.[1], 120000, "debugging port"), b = await D.pw().chromium.connectOverCDP(ws), page = await until(() => b.contexts()[0]?.pages()[0], 60000, "window"); await until(() => fs.existsSync(rt), 120000, "server"); await page.waitForFunction(() => !!window.desktopBridge); await sleep(1500);
  const state = () => JSON.parse(fs.readFileSync(rt, "utf8")), { environmentId } = await (await fetch(state().origin + "/.well-known/t3/environment")).json(); log("version", await page.evaluate(() => navigator.userAgent));
  return { page, home, state, environmentId, onboarded: async () => { await page.evaluate(async () => { const now = (await window.desktopBridge.getClientSettings()) ?? {}; await window.desktopBridge.setClientSettings({ ...now, onboardingCompletedAt: new Date().toISOString() }); }); await page.reload(); await sleep(3000); }, go: async (h) => { await page.evaluate((h) => { location.hash = h; }, h); await sleep(1500); }, close: async () => { await b.close().catch(() => {}); cp.spawnSync("taskkill", ["/pid", String(c.pid), "/T", "/F"]); } };
}
it("handoff after repeated errors", async () => {
  D.os(); W.dropGitEnv(); const root = K.tmp("ho"), DIR = P.join(root, "w"), apiLog = P.join(DIR, "api.jsonl"); fs.mkdirSync(DIR);
  const claude = await K.claudeExe(), oc = await K.npmExe("https://registry.npmjs.org/opencode-windows-x64/-/opencode-windows-x64-1.19.6.tgz", "opencode.exe");
  const U = "http://127.0.0.1:8899", list = (o) => Object.entries(o).map(([name, value]) => ({ name, value, sensitive: false }));
  const cfg = JSON.stringify({ provider: { brk: { npm: "@ai-sdk/openai-compatible", name: "Scripted", options: { baseURL: U + "/oai", apiKey: "placeholder" }, models: { x: { name: "X", limit: { context: 100000, output: 4000 } } } } } });
  const settings = { providerInstances: { claudeAgent: { driver: "claudeAgent", enabled: true, environment: list({ ANTHROPIC_BASE_URL: U, ANTHROPIC_API_KEY: "placeholder", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", DISABLE_AUTOUPDATER: "1", CLAUDE_CONFIG_DIR: P.join(root, "claude") }), config: { enabled: true, binaryPath: claude } }, opencode: { driver: "opencode", enabled: true, environment: list({ ...O2.home(root, cfg), OPENCODE_CONFIG_CONTENT: cfg }), config: { enabled: true, binaryPath: oc, customModels: ["brk/x"] } }, codex: { driver: "codex", enabled: false }, cursor: { driver: "cursor", enabled: false }, grok: { driver: "grok", enabled: false } } };
  const model = cp.spawn(process.execPath, [P.join(import.meta.dirname, "e2eApi.mjs")], { env: D.cleanEnv({ E2E_DIR: DIR }), stdio: "inherit" });
  const extra = { T3CODE_CONTEXT_HANDOFF_TOKEN_CAP: "4300" }; const demo = K.repo(P.join(root, "word-list"));
  const WORDS = "APPLE BRICK CLOUD DRUM EAGLE FLUTE GRAPE HOTEL IVORY JUNGLE".split(" "); let oldId; if (mode === "old") oldId = await Old.write(P.join(root, "home"), settings, demo, WORDS);
  let A; if (mode === "installed") A = await installed(root, settings, extra); else { D.build(L); A = await D.launch(root, settings, extra); }
  const p = A.page; p.setDefaultTimeout(12000);
  const db = (q, ...a) => { const d = new DatabaseSync(P.join(A.home, "userdata", "statev2.sqlite"), { readOnly: true }); try { return d.prepare(q).all(...a); } finally { d.close(); } };
  try {
    const r = oldId ? { code: 0 } : await M.cliAsync(A.home, ["project", "add", demo]); if (r.code) throw new Error(r.text.slice(-500)); await A.onboarded(); if (A.app) await K.size(A, 1440, 900); await O2.past(p); await sleep(2000);
    const words = "APPLE BRICK CLOUD DRUM EAGLE FLUTE GRAPE HOTEL IVORY JUNGLE".split(" "), got = () => (fs.existsSync(apiLog) ? fs.readFileSync(apiLog, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
    const Q = { claude: ["claudeAgent", /haiku/i], opencode: ["opencode", /^X\b/] };
    const pick = async (w) => { const [inst, re] = Q[w]; await p.locator('[data-chat-provider-model-picker="true"]').filter({ visible: true }).first().click(); await sleep(800); const b = p.locator(`[data-model-picker-provider="${inst}"] button`).first(); if (await b.count()) await b.click(); await sleep(700); const o = p.locator('[data-model-picker-content] [role="option"]').filter({ hasText: re }).first(); if (!(await o.count())) log("options", (await p.locator("[data-model-picker-content]").innerText()).replace(/\s+/g, " ").slice(0, 400)); await o.click(); await sleep(600); await p.keyboard.press("Escape"); await sleep(400); };
    const tid = () => decodeURIComponent(p.url().split("/").pop().split("?")[0]), runs = () => db("select json_extract(payload_json,'$.status') s from orchestration_v2_projection_runs where thread_id=?", tid()).map((x) => x.s);
    const slow = []; const say = async (t) => { let n = 0; try { n = runs().length; } catch {} const t0 = Date.now(); await K.say(p, t); const ok = await until(() => { const r = runs(); return r.length > n && !["queued", "preparing", "starting", "running", "waiting", "pending"].includes(r.at(-1)); }, 90000); slow.push(Math.round((Date.now() - t0) / 1000)); if (!ok) log("no end", t.slice(0, 30), runs()); await sleep(300); };
    if (oldId) await K.part(p, "old", async () => { await A.go(`#/${A.environmentId}/${oldId}`); await sleep(1500); const k = got().length; await pick("opencode"); await say(`What can you see (${L} old)? List the export format and the code words.`); const g = got().slice(k).at(-1); log("RESULT old thread claude > opencode | words", g?.words, "of 10, csv", g?.csv, "copies", g?.errorCopies, "via", g?.via, "missing", g?.missing); await sleep(800); await K.shot(p, "old-thread"); await pick("claude"); await say(`What can you see (${L} old back)?`); const b = got().at(-1); log("BACK old, words", b?.words, "csv", b?.csv, "via", b?.via, "runs", runs().join(",")); });
    else for (const [x, y] of [["claude", "opencode"], ["opencode", "claude"]]) await K.part(p, `${x}-to-${y}`, async () => {
      await p.getByRole("button", { name: "New thread", exact: true }).first().click(); await sleep(2000); await pick(x); slow.length = 0;
      for (let i = 1; i <= 10; i++) await say(`Step ${i}: ${i === 1 ? "Use CSV only for every export. " : ""}The code word of step ${i} is ${words[i - 1]}.`);
      log(x, "runs", runs().join(","), "seconds", slow.join(",")); const items = () => db("select count(*) c, sum(length(payload_json)) l from orchestration_v2_projection_turn_items where thread_id=?", tid())[0]; log("stored before switch", items());
      let k = got().length; await pick(y); await say(`What can you see (${L})? List the export format and the code words.`); const g = got().slice(k).at(-1);
      log("RESULT", x, ">", y, "| words", g?.words, "of 10, csv", g?.csv, "copies", g?.errorCopies, "via", g?.via, "missing", g?.missing); await sleep(800); await K.shot(p, `${x}-to-${y}`);
      k = got().length; await pick(x); await say(`What can you see (${L} back)?`); const b = got().slice(k).at(-1); log("BACK", x, "words", b?.words, "csv", b?.csv, "via", b?.via);
    });
    // neighbor: a short thread with two failures must arrive complete on both versions
    if (!oldId) await K.part(p, "short", async () => {
      await p.getByRole("button", { name: "New thread", exact: true }).first().click(); await sleep(2000); await pick("claude");
      for (const i of [1, 2, 4, 5]) await say(`Step ${i}: ${i === 1 ? "Use CSV only for every export. " : ""}The code word of step ${i} is ${words[i - 1]}.`);
      const k = got().length; await pick("opencode"); await say(`What can you see (${L} short)?`); const g = got().slice(k).at(-1); log("SHORT words", g?.words, "of 4, csv", g?.csv, "copies", g?.errorCopies, "via", g?.via);
    });
    log("DONE");
  } finally { await A.close(); model.kill(); O2.kill(); }
}, 2_300_000);
