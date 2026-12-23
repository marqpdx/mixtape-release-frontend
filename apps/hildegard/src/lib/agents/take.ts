// apps/hildegard/src/lib/agents/take.ts — the board takes an agent's work into its own clone.
//
// Export as the agent (agentrun.ts), then, as the CTO, apply and commit only in the board's own
// clone with hooks and fsmonitor off (finding §9.5; plan F2 option a). Never in the agent's clone,
// and never add it to safe.directory: git's ownership check is what stops a planted .git (§9.4).
import { exportPatch, acceptWork } from "./agentrun";
import { run } from "./spawn";

const GIT = ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false"];

// Paths a patch may not carry without the CTO reading them first: git internals under another
// name (a planted ".gitx/config" came out in P2's test), and files that tell git to run things.
const ALLOWED_DOTGIT = new Set([".gitignore", ".gitkeep"]);

/** Paths with any component starting ".git", except a .gitignore or .gitkeep file. */
export function heldPaths(paths: string[]): string[] {
  return paths.filter((p) => p.split("/").some((c, i, all) =>
    /^\.git/i.test(c) && !(i === all.length - 1 && ALLOWED_DOTGIT.has(c.toLowerCase()))));
}

async function git(clone: string, args: string[], input?: Buffer) {
  const p = await run("git", ["-C", clone, ...GIT, ...args], { cwd: clone, input });
  if (p.code !== 0) throw new Error(`git ${args[0]} failed: ${p.stderr}`.slice(0, 2000));
  return p.stdout.toString("utf8");
}

export type Taken = { commit: string; files: string[] } | { nothing: true } | { held: string[] };

/**
 * Take a Project agent's work: export it, check its paths, apply and commit it in `boardClone`
 * with `message` (subject, body and trailers), then mark it taken. A patch that touches a held
 * path is not applied; the board shows the paths and the CTO decides.
 */
export async function takeWork(project: string, boardClone: string, message: string): Promise<Taken> {
  const patch = await exportPatch(project);
  if (patch.length === 0) return { nothing: true };
  const files = (await git(boardClone, ["apply", "--numstat", "-z", "-"], patch)).split("\0")
    .map((l) => l.split("\t").pop() ?? "").filter(Boolean);
  const held = heldPaths(files);
  if (held.length) return { held };
  await git(boardClone, ["apply", "--index", "-"], patch);
  await git(boardClone, ["commit", "-q", "--no-verify", "-F", "-"], Buffer.from(message));
  const commit = (await git(boardClone, ["rev-parse", "--short", "HEAD"])).trim();
  await acceptWork(project);
  return { commit, files };
}
