// @ts-nocheck -- throwaway e2e proof: one stand-in for the Anthropic and chat-completions APIs that logs where the side-chat note is
import * as Http from "node:http"; import { txt } from "./e2eOc.ts";
export const NOTE = "You are in a side chat beside the main thread";
const text = (c) => (typeof c === "string" ? c : (c ?? []).map((b) => (b.type === "text" ? b.text : b.type === "tool_result" ? text(b.content) : "")).join("\n"));
export async function both(readme) {
  const log = [], n = (t) => t.split(NOTE).length - 1, spent = new Set();
  const s = Http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)).on("end", () => {
    const J = (o, c = 200) => { r.writeHead(c, { "content-type": "application/json" }); r.end(JSON.stringify(o)); }; let j = {}; try { j = JSON.parse(b); } catch {}
    if (q.url.startsWith("/oai")) {
      if (q.method === "GET") return J({ object: "list", data: [{ id: "a", object: "model" }] });
      const ms = j.messages ?? [], users = ms.filter((m) => m.role === "user").map((m) => txt(m.content)), last = users.at(-1) ?? "", agent = (j.tools?.length ?? 0) > 0, all = ms.filter((m) => m.role !== "system").map((m) => txt(m.content)).join("\n");
      const tag = [...last.matchAll(/\b(Z\w*\d-[a-z]+)\b/g)].at(-1)?.[1] ?? null, summary = !tag && /summar/i.test(last), heads = last.match(/^#{1,4} .+$/gm) ?? [];
      log.push({ api: "oc", t: Date.now(), agent, compact: summary, tag, inPrompt: last.includes(NOTE), notes: n(all) });
      const say = summary ? (heads.length ? heads.map((h) => h + "\n- The user asked short questions.").join("\n\n") : "The user asked short questions and got short answers.") : agent ? "Ready." : "Words";
      r.writeHead(200, { "content-type": "text/event-stream" }); const e = (o) => r.write("data: " + JSON.stringify({ id: "c1", object: "chat.completion.chunk", created: 1, model: j.model, ...o }) + "\n\n");
      e({ choices: [{ index: 0, delta: { role: "assistant", content: say }, finish_reason: null }] }); e({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 3000, completion_tokens: 5, total_tokens: 3005 } }); return r.end("data: [DONE]\n\n");
    }
    if (q.url.includes("count_tokens")) return J({ input_tokens: 3000 }); if (!q.url.startsWith("/v1/messages")) return J({ data: [] });
    const ms = j.messages ?? [], last = text(ms.findLast((m) => m.role === "user")?.content), all = ms.map((m) => text(m.content)).join("\n"), compact = /create a detailed summary/i.test(last), used = Number([...last.matchAll(/USAGE(\d+)/g)].at(-1)?.[1] ?? 3000), tag = compact ? null : ([...last.matchAll(/\b([A-Z]\w?\d-[a-z]+)\b/g)].at(-1)?.[1] ?? null), agent = (j.tools ?? []).length > 3;
    const mid = !compact && agent && /MIDTURN/.test(last) && !spent.has(tag); if (mid) spent.add(tag);
    log.push({ api: "claude", t: Date.now(), agent, compact, tag, mid, key: q.headers["x-api-key"], inPrompt: last.includes(NOTE), notes: n(all) });
    const block = mid ? { type: "tool_use", id: "toolu_" + Date.now(), name: "Read", input: { file_path: readme() } } : { type: "text", text: compact ? "<summary>The user asked short questions and got short answers.</summary>" : "Ready." }, stop = mid ? "tool_use" : "end_turn";
    const usage = { input_tokens: compact ? 3000 : (mid ? 97000 : used) - 5, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }, m = { id: "msg_" + Date.now() + Math.random().toString(36).slice(2), type: "message", role: "assistant", model: j.model, content: [], stop_reason: null, stop_sequence: null, usage };
    if (!j.stream) return J({ ...m, content: [block], stop_reason: stop }); r.writeHead(200, { "content-type": "text/event-stream" }); const e = (t, o) => r.write(`event: ${t}\ndata: ${JSON.stringify({ type: t, ...o })}\n\n`);
    e("message_start", { message: m }); e("content_block_start", { index: 0, content_block: mid ? { ...block, input: {} } : { type: "text", text: "" } }); e("content_block_delta", { index: 0, delta: mid ? { type: "input_json_delta", partial_json: JSON.stringify(block.input) } : { type: "text_delta", text: block.text } }); e("content_block_stop", { index: 0 }); e("message_delta", { delta: { stop_reason: stop, stop_sequence: null }, usage }); e("message_stop", {}); r.end();
  }); });
  await new Promise((res) => s.listen(0, "127.0.0.1", res)); return { log, url: `http://127.0.0.1:${s.address().port}`, close: () => { s.closeAllConnections(); s.close(); } };
}
