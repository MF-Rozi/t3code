// @ts-nocheck -- throwaway e2e proof, #69706
import { it } from "vite-plus/test"; import { CP, D, P, app, out, part, setup, sleep, until } from "./e2eFive.ts";
it("a cancelled turn keeps its time", async () => {
  await setup(); const root = D.tmp("time"), proj = D.gitRepo(P.join(root, "recipes"), { "a.slow": "x\n", ".gitattributes": "*.slow filter=slow\n" }); CP.execFileSync("git", ["config", "filter.slow.smudge", "sleep 2; cat"], { cwd: proj }); let a;
  try { a = await app(root, proj, { providerInstances: { q: { driver: "acpRegistry", displayName: "Lab agent", enabled: true, config: { source: "local", commandPath: process.execPath, commandArgs: [P.join(import.meta.dirname, "e2eCancelAgent.mjs")] } } }, defaultModelSelection: { instanceId: "q", model: "default" } });
    const folds = async () => JSON.stringify((await a.text()).match(/(Worked for|You stopped after|Continued for) [\d.]+ ?(ms|s|m)( \d+s)?/g)), sec = (r, k) => ((new Date(r.completedAt) - new Date(r[k])) / 1000).toFixed(1);
    for (const kind of ["worktree", "folder"]) await part(a, kind, async () => { const first = "Check the build, tool only", t = await a.launch("Check the build, " + kind, "q", "default", first, { root: kind === "folder" }); await a.show(t);
      const stored = () => a.runs(t).map((r) => `${r.status} ${sec(r, "startedAt")}s, ${sec(r, "requestedAt")}s from prompt`).join("; "), done = async (n) => { await until(() => a.runs(t).length === n && a.over(t, n - 1), 40_000, "run " + n); await sleep(1500); };
      await done(1); out(`RESULT ${kind}, cancelled turn is the latest: ${await folds()} stored ${stored()}`); await a.shot(`${kind}-1-latest`);
      await a.say("How did it go? Please finish"); await done(2); out(`RESULT ${kind}, after the next message: ${await folds()} stored ${stored()}`); await a.shot(`${kind}-2-next`);
      await a.p.reload(); await a.box().waitFor(); await sleep(2500); out(`RESULT ${kind}, after a reload: ${await folds()}`); await a.shot(`${kind}-3-reload`);
      await a.say("Check the build again, tool only"); await done(3); await a.say("Thanks"); await done(4); out(`RESULT ${kind}, a second cancelled turn and one more message: ${await folds()} stored ${stored()}`); });
  } catch (e) { out("STOPPED " + String(e.stack).slice(0, 1200)); } finally { await a?.quit().catch(() => {}); out("done"); }
}, 900_000);
