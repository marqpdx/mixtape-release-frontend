// apps/hildegard/src/lib/agents/spawn.ts — one child process for an agent turn or a board step.
//
// Input goes in on stdin and stdin is then closed: Codex waits for it to close, and a message
// starting "---" was once read by the Claude CLI as an option when passed as an argument.
import { spawn } from "node:child_process";

export type Proc = { stdout: Buffer; stderr: string; code: number | null; timedOut: boolean };

export function run(bin: string, args: string[], opts: { cwd: string; input?: string | Buffer; timeoutMs?: number; env?: NodeJS.ProcessEnv }): Promise<Proc> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd: opts.cwd, env: opts.env ?? process.env, stdio: ["pipe", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let stderr = "", timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGTERM"); }, opts.timeoutMs ?? 5 * 60_000);
    child.stdout.on("data", (b: Buffer) => { out.push(b); });
    child.stderr.on("data", (b: Buffer) => { if (stderr.length < 20_000) stderr += b; });
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ stdout: Buffer.concat(out), stderr, code, timedOut }); });
    child.stdin.on("error", () => {});
    child.stdin.end(opts.input ?? "");
  });
}
