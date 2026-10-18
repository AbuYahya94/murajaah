/**
 * Start a server in its own process group and stop exactly that group (never
 * a broad pkill). If it was given a local KV directory (wrangler dev
 * --persist-to), the directory is deleted once the processes have exited, so
 * no API content outlives the run on disk.
 */
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";

export function startGroup(cmd, args, options, persistDir = null) {
  const proc = spawn(cmd, args, { ...options, detached: true });
  const exited = new Promise((resolve) => proc.once("exit", resolve));
  proc.stop = async () => {
    try {
      process.kill(-proc.pid, "SIGTERM");
    } catch {}
    const done = await Promise.race([exited.then(() => true), new Promise((r) => setTimeout(() => r(false), 10_000))]);
    if (!done) {
      try {
        process.kill(-proc.pid, "SIGKILL");
      } catch {}
      await Promise.race([exited, new Promise((r) => setTimeout(r, 2_000))]);
    }
    // workerd may still be flushing for a moment after its parent exits.
    await new Promise((r) => setTimeout(r, 300));
    if (persistDir) rmSync(persistDir, { recursive: true, force: true });
  };
  return proc;
}
