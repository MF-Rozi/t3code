// @ts-nocheck -- throwaway: real Goose and Cline on stand-in model servers, no accounts
import * as CP from "node:child_process"; import * as FS from "node:fs"; import * as Http from "node:http"; import * as P from "node:path";
import { out, sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts";
const L = K.LABEL, txt = (c) => (typeof c === "string" ? c : (c ?? []).map((p) => p.text ?? "").join("\n"));
export const said = [];
/** One local model server. `name` is the place that received the text. */
export async function models(name, list) {
  const s = Http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)).on("end", () => {
    const J = (o, c = 200) => { r.writeHead(c, { "content-type": "application/json" }); r.end(JSON.stringify(o)); }; let j = {}; try { j = JSON.parse(b); } catch {}
    if (/\/api\/tags/.test(q.url)) return J({ models: list.map((n) => ({ name: n, model: n })) }); if (/\/api\/show/.test(q.url)) return J({ capabilities: ["completion", "tools"], model_info: { "x.context_length": 32768 } });
    if (!/completions|responses|messages/.test(q.url)) { said.push({ t: Date.now(), at: name, other: `${q.method} ${q.url.split("?")[0]}` }); return q.method === "GET" && /models/.test(q.url) ? J({ object: "list", data: list.map((id) => ({ id, object: "model" })) }) : J({ success: true, data: {} }); }
    const last = txt([...(j.messages ?? [])].reverse().find((m) => m.role === "user")?.content), all = JSON.stringify(j.messages ?? []), json = /JSON/.test(last) && !/ASKME/.test(last.slice(-200)), marks = [...new Set(all.match(/MARK-\w+/g) ?? [])], by = `${j.model} on ${name}`;
    said.push({ t: Date.now(), at: name, model: j.model, url: q.url.split("?")[0], json, marks, diff: /PRIVATE-DIFF/.test(all), tools: j.tools?.length ?? 0, start: last.slice(0, 60) });
    const text = json ? JSON.stringify({ title: `Written by ${by}`, subject: `Written by ${by}`, body: "Stand-in text.", branch: `written-by-${name.replace(/\W/g, "").toLowerCase()}`, transcription: `Written by ${by}` }) : (j.tools?.length ?? 0) || /ASKME/.test(last) ? `Answered by ${by}.` : "Short name";
    const base = { id: "c" + Date.now(), created: 1, model: j.model }, usage = { prompt_tokens: 100, completion_tokens: 9, total_tokens: 109 };
    if (!j.stream) return J({ ...base, object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }], usage });
    r.writeHead(200, { "content-type": "text/event-stream" }); const e = (delta, f = null, u) => r.write(`data: ${JSON.stringify({ ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: f }], ...(u ? { usage: u } : {}) })}\n\n`); e({ role: "assistant", content: text }); e({}, "stop", usage); r.end("data: [DONE]\n\n");
  }); }); await new Promise((x) => s.listen(0, "127.0.0.1", x)); return { url: `http://127.0.0.1:${s.address().port}`, close: () => { s.closeAllConnections(); s.close(); } };
}
export const env = (o) => Object.entries(o).map(([name, value]) => ({ name, value, sensitive: false }));
const inst = (displayName, log, cmd, args, e) => ({ driver: "acpRegistry", displayName, enabled: true, environment: env(e), config: { source: "local", commandPath: process.execPath, commandArgs: [P.join(import.meta.dirname, "e2eTee.mjs"), log, cmd, ...args] } });
export const lines = (f) => { try { return FS.readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
/** What T3 asked and what the agent then reported, without the long lists. */
export const steps = (f, t) => lines(f).filter((x) => x.t > t && !/probe|provider-test/.test(x.who)).map((x) => (x.ask ? `> ${x.ask.replace("session/", "")}${x.option ? ` ${x.option}` : ""}${x.value ? `=${x.value}` : ""}` : `${x.note ? "note" : "<"} ${x.provider ?? ""}/${x.model ?? ""}${x.stop ? ` ${x.stop}` : ""}${x.error ? ` ERROR ${x.error}` : ""}`)).filter((x, i, a) => x !== "< /" && x !== a[i - 1]);
const wget = async (url, to) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url} ${r.status}`); FS.writeFileSync(to, Buffer.from(await r.arrayBuffer())); };
export async function goose(root) {
  const d = P.join(root, "goose"), home = P.join(root, "ghome"); FS.mkdirSync(d); await wget("https://github.com/block/goose/releases/download/v1.64.0/goose-aarch64-apple-darwin.tar.bz2", P.join(d, "g.tbz"));
  const sum = CP.spawnSync("shasum", ["-a", "256", P.join(d, "g.tbz")], { encoding: "utf8" }).stdout.slice(0, 64); if (sum !== "b9bd8c8618e0d3d09786c541f80fca02b20e05e1b62b938f3d8d558f0ebbca4c") throw new Error("goose checksum " + sum); D.sh("tar", ["-xjf", P.join(d, "g.tbz"), "-C", d]);
  const exe = P.join(d, FS.readdirSync(d, { recursive: true }).map(String).find((x) => P.basename(x) === "goose")), ollama = await models("Ollama", ["qwen3:0.6b", "qwen3:latest"]), lm = await models("LM Studio", ["qwen3:0.6b", "qwen3:latest"]);
  const y = `active_provider: ollama\nproviders:\n  ollama:\n    enabled: true\n    model: "qwen3:0.6b"\n    configured: true\n  lmstudio:\n    enabled: true\n    model: "qwen3:0.6b"\n    configured: true\nGOOSE_DISABLE_KEYRING: true\nGOOSE_TELEMETRY_ENABLED: false\nOLLAMA_HOST: "${ollama.url}"\nLMSTUDIO_HOST: "${lm.url}"\nextensions: {}\n`;
  for (const c of [P.join(home, "root/config"), P.join(home, ".config/goose")]) { FS.mkdirSync(c, { recursive: true }); FS.writeFileSync(P.join(c, "config.yaml"), y); }
  const e = { HOME: home, GOOSE_PATH_ROOT: P.join(home, "root"), GOOSE_DISABLE_KEYRING: "1", GOOSE_TELEMETRY_OFF: "1", OLLAMA_HOST: ollama.url, LMSTUDIO_HOST: lm.url }, log = P.join(root, "goose.jsonl"); out(`${L} goose ${CP.spawnSync(exe, ["--version"], { encoding: "utf8", env: D.cleanEnv(e) }).stdout.trim()}`);
  return { log, exe, args: ["acp"], e, inst: inst("Goose", log, exe, ["acp"], e), close: () => { ollama.close(); lm.close(); } };
}
export async function cline(root) {
  const d = P.join(root, "cline"), home = P.join(root, "chome"), data = P.join(home, "data"); FS.mkdirSync(d); FS.mkdirSync(P.join(data, "settings"), { recursive: true });
  await new Promise((res, no) => CP.spawn("npm", ["install", "--no-audit", "--no-fund", "--prefix", d, "cline@3.0.77"], { env: D.cleanEnv(), stdio: "ignore" }).on("exit", (c) => (c ? no(new Error("npm cline " + c)) : res())));
  const api = await models("Cline API", ["x"]), at = new Date().toISOString(), one = (provider) => ({ settings: { provider, apiKey: "made-up-for-a-test", baseUrl: `${api.url}/${provider}/v1` }, updatedAt: at, tokenSource: "manual" });
  FS.writeFileSync(P.join(data, "settings/providers.json"), JSON.stringify({ version: 1, lastUsedProvider: "cline", providers: { cline: one("cline"), "cline-pass": one("cline-pass") } }));
  const exe = P.join(d, "node_modules/.bin/cline"), e = { HOME: home, CLINE_DIR: home, CLINE_DATA_DIR: data, CLINE_API_BASE_URL: api.url }, log = P.join(root, "cline.jsonl"); out(`${L} cline ${CP.spawnSync(exe, ["--version"], { encoding: "utf8", env: D.cleanEnv(e), timeout: 60_000 }).stdout.trim()}`);
  return { log, exe, args: ["--acp"], e, inst: inst("Cline", log, exe, ["--acp"], e), close: api.close };
}
/** Talks to the agent directly: what it offers, and what a provider switch does to its model. */
export async function probe(x, to, cwd) {
  const c = CP.spawn(x.exe, x.args, { env: D.cleanEnv(x.e), cwd, stdio: ["pipe", "pipe", "ignore"] }), wait = new Map(); let n = 0, b = ""; c.stdout.on("data", (d) => { b += d; let i; while ((i = b.indexOf("\n")) >= 0) { const l = b.slice(0, i); b = b.slice(i + 1); try { const m = JSON.parse(l); if (m.method === undefined) { wait.get(m.id)?.(m); wait.delete(m.id); } } catch {} } });
  const ask = (method, params) => new Promise((res) => { const id = ++n; wait.set(id, res); setTimeout(() => res({ error: "no answer in 60 s" }), 60_000).unref(); c.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); });
  const see = (r) => { const o = Object.fromEntries((r.result?.configOptions ?? []).filter((y) => ["provider", "model"].includes(y.id)).map((y) => [y.id, { now: y.currentValue, all: (y.options ?? []).flatMap((z) => z.options ?? [z]).map((z) => z.value) }])); return { ...o, error: r.error }; };
  try { await ask("initialize", { protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: "probe", version: "1" } }); const s = await ask("session/new", { cwd, mcpServers: [] }), a = see(s), id = s.result?.sessionId; const set = async (configId, value) => see(await ask("session/set_config_option", { sessionId: id, configId, value })); const p = await set("provider", to); await sleep(1500); const p2 = await set("provider", to); return { first: a, after: p, again: p2 }; } finally { c.kill("SIGKILL"); }
}
export const brief = (p) => JSON.stringify(p, (k, v) => (k === "all" && v.length > 14 ? [...v.slice(0, 14), `and ${v.length - 14} more`] : v)).slice(0, 1400);
/** Texts that arrived at a model since `t`, one short line each. */
export const arrived = (t, mark) => said.filter((x) => x.t > t && !x.other && (!mark || x.marks.includes(mark))).map((x) => `${x.model} on ${x.at}${x.json ? " (generated text)" : x.tools ? " (chat)" : " (agent's own title)"}${x.diff ? " WITH THE DIFF" : ""}`);
