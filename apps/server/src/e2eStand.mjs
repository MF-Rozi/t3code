import http from "node:http"; import fs from "node:fs";
// OpenAI-compatible stand-in. argv: <port file> <log> <hold file> <ran file>. While the hold file exists SILENT and bare continuations get no byte, PARTIAL half a reply, TOOLRUN one command and then nothing.
const [, , portFile, log, hold, ran] = process.argv; const M = "deepseek/deepseek-v4.1-flash";
const txt = (c) => (typeof c === "string" ? c : (c ?? []).map((p) => p.text ?? "").join("\n")); const marks = (t) => t.match(/ASK-[A-Z0-9]+|continue where you left off/gi)?.map((x) => (/^ask/i.test(x) ? x.slice(4) : "CONTINUE")) ?? [];
http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)).on("end", () => {
  if (q.method === "GET") { r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify({ object: "list", data: [{ id: M, object: "model" }] })); return; }
  let j = {}; try { j = JSON.parse(b); } catch {}
  const us = (j.messages ?? []).filter((m) => m.role === "user"), last = txt(us.at(-1)?.content), main = (j.tools ?? []).length > 0, held = fs.existsSync(hold), lm = marks(last), after = j.messages?.at(-1)?.role === "tool";
  const tool = (j.tools ?? []).map((t) => t.function ?? t).find((t) => /^(bash|shell.*|run_.*command|terminal|execute.*)$/i.test(t.name));
  const silent = main && held && (last.includes("SILENT") || (lm.length > 0 && lm.every((x) => x === "CONTINUE")) || (last.includes("TOOLRUN") && after)), run = main && held && last.includes("TOOLRUN") && !after && tool, partial = main && held && last.includes("PARTIAL");
  fs.appendFileSync(log, JSON.stringify({ t: Date.now(), via: q.url.split("/")[1], main, silent, partial, tool: run ? tool.name : undefined, users: us.map((m) => [...new Set(marks(txt(m.content)))].join("+")).filter(Boolean), images: us.reduce((n, m) => n + (Array.isArray(m.content) ? m.content.filter((p) => /image/.test(p.type)).length : 0), 0), names: main ? (j.tools ?? []).map((t) => (t.function ?? t).name).slice(0, 12) : undefined }) + "\n");
  if (silent) return; const base = { id: "c" + Date.now(), object: "chat.completion.chunk", created: 1, model: j.model }, usage = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }, said = main ? `Answer to: ${lm.join(" + ") || "none"}` : "Short title";
  if (!j.stream) { r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify({ ...base, object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content: said }, finish_reason: "stop" }], usage })); return; }
  r.writeHead(200, { "content-type": "text/event-stream" }); const e = (delta, f = null) => r.write(`data: ${JSON.stringify({ ...base, choices: [{ index: 0, delta, finish_reason: f }], ...(f ? { usage } : {}) })}\n\n`);
  if (partial) { e({ role: "assistant", content: "Started the work. " }); return; }
  if (run) { const ps = tool.parameters?.properties ?? {}, a = {}; for (const k of new Set([...(tool.parameters?.required ?? []), "command"])) a[k] = ps[k]?.type === "number" || ps[k]?.type === "integer" ? 5000 : ps[k]?.type === "boolean" ? false : `echo ran >> ${ran.replaceAll("\\", "/")}`; e({ role: "assistant", content: null, tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: tool.name, arguments: JSON.stringify(a) } }] }); e({}, "tool_calls"); } else { e({ role: "assistant", content: said }); e({}, "stop"); }
  r.end("data: [DONE]\n\n");
}); }).listen(0, "127.0.0.1", function () { fs.writeFileSync(portFile, String(this.address().port)); });
