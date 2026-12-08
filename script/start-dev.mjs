/**
 * Start the API in development. Only Windows gets --use-system-ca
 * (OpenAI TLS). Replit/Linux Node rejects that flag in NODE_OPTIONS.
 */
import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import process from "process";

const env = { ...process.env, NODE_ENV: process.env.NODE_ENV || "development" };

if (process.platform === "win32") {
  const parts = [env.NODE_OPTIONS, "--use-system-ca"].filter(Boolean);
  env.NODE_OPTIONS = [...new Set(parts.join(" ").split(/\s+/).filter(Boolean))].join(" ");
}

const localTsx = path.resolve(
  process.cwd(),
  "node_modules",
  ".bin",
  process.platform === "win32" ? "tsx.cmd" : "tsx",
);
const useLocalTsx = fs.existsSync(localTsx);
const cmd = useLocalTsx ? localTsx : process.platform === "win32" ? "npx.cmd" : "npx";
const args = useLocalTsx
  ? ["--import", "./script/load-env.ts", "server/index.ts"]
  : ["tsx", "--import", "./script/load-env.ts", "server/index.ts"];

const child = spawn(cmd, args, {
  stdio: "inherit",
  env,
  shell: process.platform === "win32",
});

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => {
    if (!child.killed) {
      child.kill(sig);
    }
  });
}

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
