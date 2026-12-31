// stands in front of the registry agent's own entry file: passes everything through, but a background check waits while the hold file exists
import CP from "node:child_process"; import fs from "node:fs"; import path from "node:path"; import readline from "node:readline";
const dir = import.meta.dirname, ctl = fs.readFileSync(path.join(dir, "ctl"), "utf8"), args = process.argv.slice(2);
const real = CP.spawn(process.execPath, [path.join(dir, "real.js"), ...args], { stdio: ["pipe", "inherit", "inherit"] });
const end = () => { try { real.kill("SIGKILL"); } catch {} process.exit(0); }; process.on("SIGTERM", end); process.on("SIGINT", end); process.on("SIGHUP", end); real.on("exit", (c) => process.exit(c ?? 1));
let client = "?"; const lines = readline.createInterface({ input: process.stdin }); let queue = Promise.resolve();
lines.on("line", (l) => { queue = queue.then(async () => { let m = {}; try { m = JSON.parse(l); } catch {} if (m.method === "initialize") client = m.params?.clientInfo?.name ?? "?"; if (m.method) fs.appendFileSync(path.join(ctl, "cx-calls"), `${client} ${m.method}\n`);
  if (m.method === "session/new" && client === "t3-code-provider-test") while (fs.existsSync(path.join(ctl, "cx-slow"))) await new Promise((r) => setTimeout(r, 50)); real.stdin.write(l + "\n"); }); });
lines.on("close", () => queue.then(() => real.stdin.end()));
