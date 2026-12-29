// apps/hildegard/src/app/api/recap/route.ts — one agent-flow box's conversation turns, on click
// (CTO, 2026-12-28): the CTO's messages and the agent's replies between two recaps, read from the
// session's transcript. Only the board's own page on this machine may call it, and only for a
// session the agent's own events.jsonl names.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { PUDDLEJUMP, roster } from "@/lib/sources";
import { exchangesOf } from "@/lib/recaps";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;

export async function GET(req: Request) {
  const host = req.headers.get("host") ?? "";
  const site = req.headers.get("sec-fetch-site");
  if (!LOOPBACK.test(host) || (site && site !== "same-origin"))
    return Response.json({ error: "Only the board on this machine reads transcripts." }, { status: 403 });
  const u = new URL(req.url);
  const agent = roster().find((a) => a.name === u.searchParams.get("agent"));
  const session = u.searchParams.get("session") ?? "", at = u.searchParams.get("at") ?? "";
  if (!agent || !/^[\w-]+$/.test(session)) return Response.json({ error: "Unknown agent or session." }, { status: 400 });
  const ev = path.join(PUDDLEJUMP, "agents", agent.name.toLowerCase(), "events.jsonl");
  if (!existsSync(ev) || !readFileSync(ev, "utf8").includes(`"session": "${session}"`) && !readFileSync(ev, "utf8").includes(`"session":"${session}"`))
    return Response.json({ error: `That session isn't ${agent.name}'s.` }, { status: 403 });
  const exchanges = exchangesOf(session, at);
  if (!exchanges) return Response.json({ error: "No transcript for that session on this machine." }, { status: 404 });
  return Response.json({ exchanges });
}
