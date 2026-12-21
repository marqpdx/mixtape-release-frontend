// apps/hildegard/src/app/api/answer/route.ts — the CTO answers an agent's ask from /puddlejump
// (CTO, 2026-12-20). Writes one file in puddlejump/agents/<name>/answers/, shaped as
// agents/README.md §2; not committed. The agent reads it at its next stop and deletes it.
// Same guardrail as the runner: only the board's own page on this machine may call it.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PUDDLEJUMP, roster } from "@/lib/sources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;
const q = (s: string) => JSON.stringify(s);

export async function POST(req: Request) {
  const host = req.headers.get("host") ?? "";
  const origin = req.headers.get("origin");
  if (!LOOPBACK.test(host) || !origin || new URL(origin).host !== host)
    return Response.json({ error: "Answers come only from the board on this machine." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { to?: string; re?: string; text?: string };
  const text = String(b.text ?? "").trim(), re = String(b.re ?? "").trim();
  const agent = roster().find((a) => a.name === b.to);
  if (!agent) return Response.json({ error: "Unknown agent." }, { status: 400 });
  if (!text || text.length > 8000) return Response.json({ error: "Write an answer (under 8000 characters)." }, { status: 400 });
  const d = new Date(), pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const topic = (re.replace(/^Q:\s*/i, "") || text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").split("-").slice(0, 5).join("-") || "answer";
  const dir = path.join(PUDDLEJUMP, "agents", agent.name.toLowerCase(), "answers");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  let file = path.join(dir, `${stamp}-cto-${topic}.md`);
  for (let i = 2; existsSync(file); i++) file = path.join(dir, `${stamp}-cto-${topic}-${i}.md`);
  writeFileSync(file, `---\nfrom: CTO\nto: ${agent.name}\nre: ${q(re)}\nwritten: ${d.toISOString().slice(0, 16)}\n---\n\n${text}\n`, { flag: "wx" });
  return Response.json({ ok: true, file: path.relative(PUDDLEJUMP, file) });
}
