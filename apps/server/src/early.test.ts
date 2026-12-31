// @ts-nocheck -- throwaway e2e proof
import * as FS from "node:fs"; import * as Http from "node:http"; import * as P from "node:path"; import { it } from "vite-plus/test";
import { out, sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts"; import * as W from "./e2eWs.ts";
const L = K.LABEL, ONLY = L.split("-")[1], flat = (s) => s.replace(/\s+/g, " ").trim();
it("an account change that ends during the check", async () => {
  D.os(); D.build(L); const root = K.tmp("early"), ctl = P.join(root, "ctl"); FS.mkdirSync(ctl); FS.mkdirSync(P.join(root, "cxhome")); let visits = 0;
  const web = Http.createServer((q, r) => { if (/^\/login\//.test(q.url)) visits++; r.end("<h1>Demo sign-in page</h1>"); }); await new Promise((r) => web.listen(0, "127.0.0.1", r)); FS.writeFileSync(P.join(ctl, "url"), `http://127.0.0.1:${web.address().port}/login/`);
  const env = (name, value) => ({ name, value, sensitive: false });
  const a = await D.launch(root, { providerInstances: {
    demo: { driver: "acpRegistry", displayName: "Demo Agent", enabled: true, config: { source: "local", commandPath: process.execPath, commandArgs: [P.join(import.meta.dirname, "e2eSign.mjs"), ctl, "early"] } },
    cx: { driver: "acpRegistry", displayName: "Codex ACP", enabled: true, environment: [env("CODEX_HOME", P.join(root, "cxhome")), env("CODEX_API_KEY", "sk-made-up-for-a-test")], config: { source: "registry", agentId: "codex-acp" } } } });
  const { page } = a, pic = (n) => K.shot(page, n), f = (n) => P.join(ctl, n), touch = (n, t = "") => FS.writeFileSync(f(n), t), rm = (...l) => l.forEach((n) => FS.rmSync(f(n), { force: true }));
  const btn = (n, s = page) => s.getByRole("button", { name: n, exact: typeof n === "string" }).filter({ visible: true }).first(), dlg = () => page.locator('[role="dialog"]').filter({ visible: true }).last();
  const text = () => K.text(page), checking = async () => /Checking ACP authentication/.test(await text());
  const row = async () => { const t = await text(), i = t.lastIndexOf("\nAccount\n"); return flat(t.slice(i, i + 200)); };
  const checks = (n) => (FS.existsSync(f(n)) ? FS.readFileSync(f(n), "utf8").split("\n").filter((l) => /provider-test session\/new/.test(l)).length : 0);
  const open = async (id) => { await a.go(`#/settings/providers?environmentId=${a.environmentId}&instanceId=${id}`); await K.until(async () => /\nAccount\n/.test(await text()), 25_000, `account row of ${id}`); await K.until(async () => !/Discovering/.test(await text()), 60_000); await sleep(800); };
  const back = async (what, log) => { const t = Date.now(), ok = await K.until(() => btn("Sign out").count(), 20_000); out(`${L} RESULT ${what}: Sign out ${ok ? `back after ${((Date.now() - t) / 1000).toFixed(1)} s` : "still missing after 20 s"}, still checking ${await checking()}, checks ${checks(log)}, row ${JSON.stringify(await row())}, status ${JSON.stringify(await status())}`); return ok; };
  const recover = async () => { await btn(/refresh|checked/i).click({ timeout: 8000 }).catch((e) => out(`${L} refresh ${flat(e.message).slice(0, 150)}`)); out(`${L} a manual refresh brings Sign out back: ${!!(await K.until(() => btn("Sign out").count(), 30_000))}`); };
  const doneOk = async () => { await K.until(async () => (await btn("Done").count()) || (!(await btn("Open browser").count()) && /Signed in/.test(await row())), 60_000, "signed in"); if (await btn("Done").count()) await btn("Done").click(); await sleep(700); };
  const signInDlg = () => page.locator('[role="dialog"]').filter({ visible: true, hasText: /^\s*Sign in to / });
  const closeSignIn = async () => { if (await signInDlg().count()) { await page.keyboard.press("Escape"); await sleep(600); } };
  const status = async () => { const t = await text(), i = t.indexOf("\nStatus\n"); return flat(t.slice(i, i + 170)); };
  const part = (name, f) => (name === ONLY ? K.part(page, name, f) : null);
  try {
    await a.onboarded(); await K.size(a, 1200, 820);
    // local agent
    const begin = async () => { await btn(/^(Sign in|Retry sign-in|Change account)$/).click(); await btn("Open browser").waitFor({ timeout: 30_000 }); await sleep(400); };
    const accept = async (v) => { const n = visits; await btn("Open browser").click(); await K.until(() => visits > n, 20_000); await K.until(() => FS.existsSync(f("log-early")) && /accept/.test(FS.readFileSync(f("log-early"), "utf8").split("\n").at(-2) ?? ""), 15_000, "consent"); touch("go-early", v); };
    const signIn = async () => { touch("slow-early"); await accept("ok"); await doneOk(); };
    await part("local", async () => {
      await open("demo"); await begin(); await signIn(); await K.until(checking, 10_000); out(`${L} local while checked: checking ${await checking()}, row ${JSON.stringify(await row())}`); await pic("l1-checking");
      await begin(); await btn("Cancel sign-in", dlg()).click(); await sleep(900); await closeSignIn(); rm("slow-early");
      const ok = await back("local, cancelled change", "calls-early"); await pic("l2-after-cancel"); if (!ok) await recover();
      await begin(); await signIn(); await begin(); await accept("no"); await K.until(async () => /refused/.test(await text()), 20_000, "refusal"); await sleep(400); await pic("l3-refused"); await closeSignIn(); rm("slow-early"); if (!(await back("local, refused change", "calls-early"))) await recover();
      await begin(); await signIn(); await begin(); await signIn(); rm("slow-early"); if (!(await back("local, early change that succeeds", "calls-early"))) await recover();
      const n = checks("calls-early"); await sleep(8000); out(`${L} RESULT local, idle: ${checks("calls-early") - n} more checks in 8 s`);
    });
    await part("turn", async () => {
      const proj = K.repo(P.join(root, "acme")); D.addProject(a.home, proj); await open("demo");
      await begin(); await accept("ok"); await doneOk(); await back("plain sign-in", "calls-early");
      const go = async (title) => { const id = await D.thread(a.home, proj, "Hello", title, "demo", "demo-1"); await K.until(() => /t3-code session\/prompt/.test(FS.readFileSync(f("calls-early"), "utf8")), 40_000, "prompt"); await sleep(1500); return id; };
      const calls = () => FS.readFileSync(f("calls-early"), "utf8").trim().split("\n").slice(-14);
      touch("slow-early"); await btn(/refresh|checked/i).click({ timeout: 8000 }).catch((e) => out(`${L} ${flat(e.message).slice(0, 120)}`)); await sleep(1500); out(`${L} refresh while signed in: checking ${await checking()}, row ${JSON.stringify(await row())}`); rm("slow-early"); await back("after that refresh", "calls-early");
      await begin(); await signIn(); await K.until(checking, 10_000, "check running"); const id = await go("Demo turn"); out(`${L} turn ran during the check: checking ${await checking()}, row ${JSON.stringify(await row())}, status ${JSON.stringify(await status())}`); rm("slow-early");
      const ok = await back("turn started during the check", "calls-early"); out(`${L} calls ${JSON.stringify(calls())}`); await pic("t1-after"); if (!ok) await recover();
      await go("Second turn"); await sleep(3000); out(`${L} RESULT turn with no check running: Sign out ${!!(await btn("Sign out").count())}, status ${JSON.stringify(await status())}`);
      await a.go(`#/${a.environmentId}/${id}`); await sleep(3000); out(`${L} thread shows the reply: ${/Reply from the demo agent/.test(await text())}`);
    });
    // registry agent, installed by T3 from the public registry
    await part("registry", async () => {
      const ws = await W.connect(a.home, a.state().origin); const t = Date.now(); const got = await ws.call("server.prepareAcpRegistryAgent", { agentId: "codex-acp" }, null, 300_000); out(`${L} registry install ${JSON.stringify(got)} in ${Math.round((Date.now() - t) / 1000)} s`);
      const main = FS.readdirSync(a.home, { recursive: true }).map(String).filter((x) => /@agentclientprotocol\/codex-acp\/dist\/index\.js$/.test(x)); out(`${L} installed at ${JSON.stringify(main)}`); if (!main.length) throw new Error("agent not found");
      const dir = P.dirname(P.join(a.home, main[0])); FS.renameSync(P.join(dir, "index.js"), P.join(dir, "real.js")); FS.writeFileSync(P.join(dir, "ctl"), ctl); FS.writeFileSync(P.join(dir, "index.js"), "#!/usr/bin/env node\n" + FS.readFileSync(P.join(import.meta.dirname, "e2eHold.mjs"), "utf8"), { mode: 0o755 });
      await ws.call("server.refreshProviders", { instanceId: "cx" }).catch((e) => out(`${L} refresh ${e.message.slice(0, 200)}`)); ws.close(); await open("cx"); await K.until(async () => !(await checking()), 60_000); await sleep(1000); out(`${L} registry signed out: row ${JSON.stringify(await row())}`); await pic("r1-signed-out");
      const pick = async (m) => { await btn(/^(Sign in|Retry sign-in|Change account)$/).click(); await sleep(900); await dlg().getByRole("combobox").click(); await sleep(400); out(`${L} methods ${JSON.stringify(await page.getByRole("option").allInnerTexts())}`); await page.getByRole("option", { name: m, exact: true }).click(); await sleep(400); await btn(/^(Sign in|Retry sign-in|Change account)$/, dlg()).click(); };
      const change = async () => { await pick("ChatGPT (device code)"); await sleep(1500); rm("cx-slow"); const w = await K.until(async () => btn("Cancel sign-in", dlg()).count(), 40_000); await K.until(async () => btn("Open browser", dlg()).count(), 40_000); await sleep(400); out(`${L} registry change running ${!!w}, link offered ${!!(await btn("Open browser", dlg()).count())}`); };
      touch("cx-slow"); await pick("API Key"); await doneOk(); await K.until(checking, 10_000); out(`${L} registry while checked: checking ${await checking()}, row ${JSON.stringify(await row())}`); await pic("r2-checking");
      await change(); await btn("Cancel sign-in", dlg()).click(); await sleep(900); await closeSignIn();
      const ok = await back("registry, cancelled change", "cx-calls"); await pic("r3-after-cancel"); if (!ok) await recover();
      const n = checks("cx-calls"); await sleep(8000); out(`${L} RESULT registry, idle: ${checks("cx-calls") - n} more checks in 8 s`);
      await a.app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false }); }); await btn("Sign out").click(); await sleep(1200); const c = page.locator('[role="alertdialog"]').filter({ visible: true }); if (await c.count()) await c.last().getByRole("button").last().click();
      await K.until(async () => btn(/^(Sign in|Retry sign-in)$/).count(), 40_000, "signed out"); await K.until(async () => !(await checking()), 40_000); out(`${L} registry signed out again: checking ${await checking()}, row ${JSON.stringify(await row())}, calls ${JSON.stringify([...new Set(FS.readFileSync(f("cx-calls"), "utf8").trim().split("\n"))])}`); await pic("r4-signed-out");
    });
  } finally { rm("slow-early", "cx-slow"); await a.close(); web.closeAllConnections(); web.close(); }
}, 1_200_000);
