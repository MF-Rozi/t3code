// @ts-nocheck -- throwaway e2e proof
import * as CP from "node:child_process"; import * as FS from "node:fs"; import * as Http from "node:http"; import * as P from "node:path"; import { it } from "vite-plus/test";
import { out, sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts"; import * as M from "./e2eMore.ts";
const L = K.LABEL, W = "APPLE BRICK CLOUD DRUM EAGLE FLUTE GRAPE HOTEL IVORY JUNGLE".split(" ");
const LONG = "upstream model pool rejected the request. " + "The deployment behind this route is draining and cannot take new work right now. ".repeat(23);
const txt = (c) => (typeof c === "string" ? c : (c ?? []).filter((p) => p.type === "text").map((p) => p.text).join("\n"));
/** One scripted model for Claude (/v1/messages) and OpenCode (/oai). Steps 4 to 10 fail with one long error. */
async function model() {
  const got = [];
  const s = Http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)).on("end", () => {
    let j; try { j = JSON.parse(b); } catch {} const oai = q.url.startsWith("/oai"), json = (c, o) => { r.writeHead(c, { "content-type": "application/json" }); r.end(JSON.stringify(o)); };
    if (!j?.messages || q.url.includes("count_tokens")) return json(200, q.url.includes("count_tokens") ? { input_tokens: 10 } : { data: [] });
    const us = j.messages.filter((m) => m.role === "user").map((m) => txt(m.content).replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "").trim()).filter(Boolean), tail = (us.at(-1) ?? "").slice(-420);
    const step = +(/^Step (\d+):/m.exec(tail)?.[1] ?? 0), ask = /what can you see/i.test(tail), all = j.messages.map((m) => txt(m.content)).join("\n"), seen = W.filter((w, i) => all.includes(`The code word of step ${i + 1} is ${w}.`));
    if (ask) got.push({ via: oai ? "opencode" : "claude", words: seen.length, missing: W.filter((w) => !seen.includes(w)), csv: all.includes("Use CSV only"), errorCopies: (all.match(/upstream model pool rejected/g) ?? []).length });
    if (step >= 4) return json(400, oai ? { error: { message: LONG, type: "invalid_request_error" } } : { type: "error", error: { type: "invalid_request_error", message: LONG } });
    const say = step ? `Answer ${step}: noted.` : ask ? `I can see ${seen.length} of 10 code words: ${seen.join(", ")}.${all.includes("Use CSV only") ? " You asked for CSV only." : " I see no export format."}` : "Ready.";
    if (!j.stream) return json(200, oai ? { id: "c", object: "chat.completion", created: 1, model: j.model, choices: [{ index: 0, message: { role: "assistant", content: say }, finish_reason: "stop" }], usage: { prompt_tokens: 9, completion_tokens: 9, total_tokens: 18 } } : { id: "msg_1", type: "message", role: "assistant", model: j.model, content: [{ type: "text", text: say }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } });
    r.writeHead(200, { "content-type": "text/event-stream" });
    if (oai) { const c = (d, f = null) => r.write("data: " + JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 1, model: j.model, choices: [{ index: 0, delta: d, finish_reason: f }] }) + "\n\n"); c({ role: "assistant", content: say }); c({}, "stop"); r.write("data: [DONE]\n\n"); return r.end(); }
    const e = (t, o) => r.write(`event: ${t}\ndata: ${JSON.stringify({ type: t, ...o })}\n\n`), usage = { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
    e("message_start", { message: { id: "msg_" + Date.now(), type: "message", role: "assistant", model: j.model, content: [], stop_reason: null, stop_sequence: null, usage } }); e("content_block_start", { index: 0, content_block: { type: "text", text: "" } }); e("content_block_delta", { index: 0, delta: { type: "text_delta", text: say } }); e("content_block_stop", { index: 0 }); e("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage }); e("message_stop", {}); r.end();
  }); });
  await new Promise((r) => s.listen(0, "127.0.0.1", r)); return { got, url: `http://127.0.0.1:${s.address().port}`, close: () => { s.closeAllConnections(); s.close(); } };
}
const launch = async (_exe, root, settings, extra) => { const a = await D.launch(root, settings, extra); a.page.setDefaultTimeout(12_000); return a; };
it("handoff after repeated provider errors in the macOS app", async () => {
  D.os(); out(`${L} commit parent ${D.sh("git", ["rev-parse", "HEAD"]).trim()}`); const root = K.tmp("handoff"), api = await model();
  const claude = await K.npmExe("https://registry.npmjs.org/@anthropic-ai/claude-code-darwin-arm64/-/claude-code-darwin-arm64-2.1.358.tgz", "claude"), oc = await K.npmExe("https://registry.npmjs.org/opencode-darwin-arm64/-/opencode-darwin-arm64-1.19.6.tgz", "opencode"), exe = D.build(L), user = P.join(root, "user"); FS.mkdirSync(user);
  const env = (o) => Object.entries(o).map(([name, value]) => ({ name, value, sensitive: false }));
  const settings = { providerInstances: { claudeAgent: { driver: "claudeAgent", enabled: true, environment: env({ ANTHROPIC_BASE_URL: api.url, ANTHROPIC_API_KEY: "placeholder", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", DISABLE_AUTOUPDATER: "1", CLAUDE_CONFIG_DIR: P.join(user, "claude") }), config: { binaryPath: claude } }, opencode: { driver: "opencode", enabled: true, environment: env({ XDG_CONFIG_HOME: P.join(user, "c"), XDG_DATA_HOME: P.join(user, "d"), XDG_STATE_HOME: P.join(user, "s"), OPENCODE_CONFIG_CONTENT: JSON.stringify({ provider: { brk: { npm: "@ai-sdk/openai-compatible", name: "Scripted", options: { baseURL: `${api.url}/oai`, apiKey: "placeholder" }, models: { x: { name: "X", limit: { context: 100000, output: 4000 } } } } } }) }), config: { binaryPath: oc, customModels: ["brk/x"] } }, codex: { driver: "codex", enabled: false }, cursor: { driver: "cursor", enabled: false }, grok: { driver: "grok", enabled: false } } };
  const a = await launch(exe, root, settings, { T3CODE_CONTEXT_HANDOFF_TOKEN_CAP: "4300" }), p = a.page, db = M.db(a.home); out(`${L} page ${p.url()} agent ${await p.evaluate(() => navigator.userAgent)}`);
  try {
    await D.client(p, {}); const dir = K.repo(P.join(root, "word-list")); D.addProject(a.home, dir); await p.reload(); await sleep(6000);
    await p.evaluate(() => { location.hash = "#/"; }); await sleep(3000); const nt = p.getByRole("button", { name: "New thread", exact: true }).first(), go = p.getByRole("button", { name: "Start", exact: true }).filter({ visible: true }).first();
    for (let i = 0; i < 5 && !(await nt.isVisible()); i++) { if (await go.count()) await go.click(); await sleep(3000); } if (!(await nt.isVisible())) { await K.shot(p, "stuck"); throw new Error(`stuck at ${p.url()}: ${await K.tail(p)}`); } out(`${L} past first run: ${p.url()}`);
    const MODELS = { claude: ["claudeAgent", /haiku/i], opencode: ["opencode", /^X\b/] };
    const pick = async (w) => { const [inst, re] = MODELS[w]; const o = p.locator('[data-model-picker-content] [role="option"]').filter({ hasText: re }).first();
      for (let i = 0; i < 6; i++) { await p.locator('[data-chat-provider-model-picker="true"]').filter({ visible: true }).first().click(); await sleep(800); const b = p.locator(`[data-model-picker-provider="${inst}"] button`).first(); if (await b.count()) await b.click(); await sleep(700); if (await o.count()) break; if (i === 5) throw new Error(`no ${w} model: ${await p.locator("[data-model-picker-content]").innerText()}`); await p.keyboard.press("Escape"); await sleep(5000); }
      await o.click(); await sleep(500); await p.keyboard.press("Escape"); await sleep(300); };
    const tid = () => decodeURIComponent(p.url().split("/").pop().split("?")[0]), runs = () => db("select json_extract(payload_json,'$.status') s from orchestration_v2_projection_runs where thread_id=?", tid()).map((x) => x.s);
    const say = async (t) => { let k = 1; try { k = runs().length + 1; } catch {} await K.say(p, t); const ok = await K.until(() => { try { const r = runs(); return r.length >= k && !["queued", "preparing", "starting", "running", "waiting"].includes(r.at(-1)); } catch { return false; } }, 60_000); if (!ok) out(`${L} no end: ${t.slice(0, 30)} ${JSON.stringify(runs())}`); await sleep(300); };
    const cases = async (x, y, n, name, first, fails) => K.part(p, name, async () => {
      await p.getByRole("button", { name: "New thread", exact: true }).first().click(); await sleep(1500); await pick(x); for (let i = first; i <= n; i++) if (!fails || fails.includes(i)) await say(`Step ${i}: ${i === 1 ? "Use CSV only for every export. " : ""}The code word of step ${i} is ${W[i - 1]}.`);
      const sent = runs(), k = api.got.length; await pick(y); await say("What can you see? List the export format and the code words."); const r = api.got.slice(k).at(-1); out(`${L} RESULT ${name} runs ${JSON.stringify(sent)} ${JSON.stringify(r)}`); await sleep(700); await K.shot(p, name);
      const k2 = api.got.length; await pick(x); await say("What can you see now?"); out(`${L} BACK ${name} ${JSON.stringify(api.got.slice(k2).at(-1))}`); });
    await cases("claude", "opencode", 10, "claude-to-opencode", 1); await cases("opencode", "claude", 10, "opencode-to-claude", 1);
    await cases("claude", "opencode", 5, "short-thread", 1);
  } finally { await a.close(); api.close(); }
  out(`${L} done`);
}, 2_000_000);
