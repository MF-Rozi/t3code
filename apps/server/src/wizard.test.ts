// @ts-nocheck -- throwaway e2e proof
import * as FS from "node:fs"; import * as Http from "node:http"; import * as P from "node:path"; import { it } from "vite-plus/test";
import { out, sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts";
const L = K.LABEL, flat = (s) => s.replace(/\s+/g, " ").trim();
it("a sign-in started from Add provider", async () => {
  D.os(); const codexP = K.codexExe().catch((e) => { out("codex " + e.message); return null; }); D.build(L); const codex = await codexP;
  const root = K.tmp("signin"), ctl = P.join(root, "ctl"); FS.mkdirSync(ctl); let visits = 0;
  // The page the real default browser opens. Loading it is what approves the sign-in.
  const web = Http.createServer((q, r) => { const m = /^\/login\/(\w+)/.exec(q.url)?.[1]; if (m) { visits++; out(`${L} browser opened /login/${m} with ${/Version\/[\d.]+ Safari/.exec(q.headers["user-agent"])?.[0] ?? q.headers["user-agent"]}`); if (!FS.existsSync(P.join(ctl, "manual"))) FS.writeFileSync(P.join(ctl, `go-${m}`), "ok"); } r.end("<h1>Signed in, you can close this tab</h1>"); });
  await new Promise((r) => web.listen(0, "127.0.0.1", r)); FS.writeFileSync(P.join(ctl, "url"), `http://127.0.0.1:${web.address().port}/login/`);
  const inst = (mode, displayName) => ({ driver: "acpRegistry", displayName, enabled: true, config: { source: "local", commandPath: process.execPath, commandArgs: [P.join(import.meta.dirname, "e2eSign.mjs"), ctl, mode] } });
  const a = await D.launch(root, { providerInstances: { sbrowser: inst("browser", "Demo Browser"), stwo: inst("two", "Demo Two"), sterm: inst("term", "Demo Terminal"), sout: inst("out", "Demo Out") } }, codex ? { PATH: `${P.dirname(codex)}:${process.env.PATH}`, CODEX_HOME: P.join(root, "codex-home"), CODEX_API_KEY: "sk-made-up-for-a-test", QWEN_HOME: P.join(root, "qwen") } : {}); FS.mkdirSync(P.join(root, "codex-home"), { recursive: true });
  const { page } = a; const pic = (n) => K.shot(page, n);
  // Holds only the reply to the named request, like a slow connection would.
  const hold = { tag: null, ids: new Set(), queue: [], release: null };
  await page.routeWebSocket(/.*/, (ws) => { const s = ws.connectToServer(); hold.seen = true;
    ws.onMessage((m) => { try { for (const x of [JSON.parse(String(m))].flat()) if (hold.tag && x.tag === hold.tag) { hold.ids.add(String(x.id)); out(`${L} request ${x.tag} held`); } } catch {} s.send(m); });
    s.onMessage((m) => { try { const l = [JSON.parse(String(m))].flat(); const kept = l.filter((x) => x._tag === "Exit" && hold.ids.has(String(x.requestId))); if (kept.length) { hold.queue.push(() => ws.send(JSON.stringify(kept))); const rest = l.filter((x) => !kept.includes(x)); if (rest.length) ws.send(JSON.stringify(rest)); return; } } catch {} ws.send(m); }); }).catch((e) => out("route " + e.message));
  const free = () => { hold.tag = null; hold.queue.splice(0).forEach((f) => f()); hold.ids.clear(); };
  const dlg = () => page.locator('[role="dialog"]').filter({ visible: true }).last();
  const btn = (n, scope = page) => scope.getByRole("button", { name: n, exact: typeof n === "string" }).filter({ visible: true }).first();
  const focus = () => page.evaluate(() => { const e = document.activeElement; return e === document.body ? "body" : (e?.innerText || e?.getAttribute("aria-label") || e?.tagName).trim().slice(0, 60); });
  const row = async () => { const t = await K.text(page); const i = t.lastIndexOf("\nAccount\n"); return flat(t.slice(i, i + 230)); };
  const dialogs = () => page.locator('[role="dialog"]').filter({ visible: true }).count();
  const say = async (w) => out(`${L} ${w}: dialogs ${await dialogs()}, focus ${JSON.stringify(await focus())}, dialog ${JSON.stringify((await dialogs()) ? flat(await dlg().innerText()).slice(0, 260) : "")}, row ${JSON.stringify((await row()).slice(0, 170))}`);
  const open = async (id) => { await a.go(`#/settings/providers?environmentId=${a.environmentId}&instanceId=${id}`); await K.until(async () => /\nAccount\n/.test(await K.text(page)), 25_000, `account row of ${id}`); await K.until(async () => !/Discovering/.test(await K.text(page)), 40_000); await sleep(800); };
  const press = (n) => btn(n).click({ timeout: 15_000 });
  const pickM = async (re) => { const cb = dlg().getByRole("combobox"); if (!(await cb.count())) return "only method"; await cb.first().click(); await sleep(500); const o = await page.getByRole("option").allInnerTexts(), n = o.find((x) => re.test(x)) ?? o[0]; await page.getByRole("option", { name: n, exact: true }).click(); await sleep(400); return `${n} of ${JSON.stringify(o)}`; };
  const START = /^(Sign in|Retry sign-in|Change account)$/, close = async () => { for (let i = 0; i < 4 && (await dialogs()) > 1; i++) { await page.keyboard.press("Escape"); await sleep(600); } };
  const add = async (word, exact) => { await a.go(`#/settings/providers?environmentId=${a.environmentId}`); await sleep(1500); await btn("Add provider").click(); await sleep(1000); await btn("Show more", dlg()).click(); await sleep(800); await page.getByPlaceholder("Search agents…").fill(word); await page.keyboard.press("Enter"); await sleep(4000); out(`${L} registry list for ${word}: ${JSON.stringify(flat(await dlg().innerText()).slice(0, 300))}`); await dlg().getByRole("button", { name: exact }).filter({ visible: true }).first().click(); await btn("Continue to sign-in", dlg()).click({ timeout: 90_000 }); await sleep(3000); await K.until(async () => !/Discovering/.test(await dlg().innerText()), 120_000); await say(`${word} wizard`); };
  try {
    await a.onboarded(); await K.size(a, 1200, 820);
    await K.part(page, "qwen", async () => { await add("qwen", /^Add\b/); await pic("w1-qwen-wizard"); const n = await dialogs(); await btn(START, dlg()).click(); await sleep(2500); await say("qwen sign-in"); await pic("w2-qwen-dialog"); if ((await dialogs()) > n) { await page.keyboard.press("Escape"); await sleep(800); await say("qwen after Escape"); await press("Continue sign-in"); await sleep(1800); await say("qwen continued"); await pic("w3-qwen-continued"); } await btn(/^Cancel( sign-in)?$/, dlg()).click(); await sleep(2500); await say("qwen cancelled"); await pic("w4-qwen-cancelled"); });
    await close(); await page.reload(); await sleep(4000);
    await K.part(page, "codexacp", async () => { await add("codex", /^Add\b.*codex/i).catch(async (e) => { if (!/Timeout/.test(e.message)) throw e; await dlg().getByRole("button", { name: /^Add\b/ }).filter({ visible: true }).first().click(); await btn("Continue to sign-in", dlg()).click({ timeout: 90_000 }); await sleep(3000); }); const n = await dialogs(); await btn(START, dlg()).click(); await sleep(1200); await say("codex-acp sign-in"); out(`${L} method ${await pickM(/api key/i)}`); if ((await btn(START, dlg()).count()) && !(await btn("Done").count())) await btn(START, dlg()).click().catch(() => {}); const ok = await K.until(async () => (await btn("Done").count()) || /Signed in/.test(await dlg().innerText()), 60_000); await say(`codex-acp finished ${!!ok}`); await pic("w5-codexacp-signed-in"); if ((await dialogs()) > n && (await btn("Done").count())) { await press("Done"); await sleep(900); } await say("codex-acp back in the wizard"); await pic("w6-codexacp-wizard"); });
  } finally { free(); await a.close(); web.closeAllConnections(); web.close(); }
}, 900_000);
