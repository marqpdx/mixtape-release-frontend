// apps/hildegard/src/lib/recaps.ts — the agent-flow view's recaps (CTO, 2026-12-28).
//
// A recap is the one- or two-sentence "where we are" Claude Code writes into a session's
// transcript when the CTO comes back to it (a system entry, subtype away_summary). Their
// granularity is what the flow wants: one box per recap, holding the conversation turns since
// the one before. Which agent a session belongs to comes from the session ids the turn-line hook
// writes to agents/<name>/events.jsonl; transcripts are found under ~/.claude/projects/*/<id>.jsonl.
// Read only, laptop only (no transcripts where Hildegard is deployed: the view falls back to turns).
// Transcripts run to megabytes, so each is parsed once per change (cached by size and mtime).
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Recap, Exchange } from "./desk-shared";

const PROJECTS = process.env.BOARD_TRANSCRIPTS_DIR ?? path.join(os.homedir(), ".claude", "projects");
const ASK_MAX = 2000, REPLY_MAX = 6000, EXCHANGES_MAX = 40;
const dayOf = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-CA"); };

const ago = (iso: string) => { const t = Date.parse(iso); return Number.isNaN(t) ? null : Math.max(0, Math.round((Date.now() - t) / 60_000)); };
type Span = { at: string; day: string; text: string; exchanges: Exchange[] };
type Parsed = { key: string; recaps: Span[]; tail: Exchange[] };
const cache = new Map<string, Parsed>();

export function transcriptOf(session: string): string | null {
  if (!/^[\w-]+$/.test(session) || !existsSync(PROJECTS)) return null;
  for (const d of readdirSync(PROJECTS)) {
    const p = path.join(PROJECTS, d, `${session}.jsonl`);
    if (existsSync(p)) return p;
  }
  return null;
}

const textOf = (content: unknown): string => typeof content === "string" ? content
  : Array.isArray(content) ? content.filter((b) => b?.type === "text").map((b) => String(b.text ?? "")).join("\n") : "";
// What the CTO typed: plain user messages, not tool results, harness notes or slash-command wrappers.
const isPrompt = (t: string) => t.trim() !== "" && !/^\s*<(local-command|command-|system-reminder|task-notification)/.test(t);

function parse(file: string): Parsed {
  const st = statSync(file), key = `${st.size}:${st.mtimeMs}`;
  const hit = cache.get(file);
  if (hit?.key === key) return hit;
  const recaps: Span[] = [];
  let open: Exchange[] = [], cur: Exchange | null = null, lastMsg = "";
  const close = () => { if (cur) { open.push(cur); cur = null; } };
  for (const raw of readFileSync(file, "utf8").split("\n")) {
    if (!raw.includes('"away_summary"') && !raw.includes('"type":"user"') && !raw.includes('"type":"assistant"')) continue;
    let e: Record<string, any>;
    try { e = JSON.parse(raw); } catch { continue; }
    if (e.isSidechain) continue;
    if (e.type === "system" && e.subtype === "away_summary") {
      close();
      const at = String(e.timestamp ?? "");
      recaps.push({ at, day: dayOf(at), text: String(e.content ?? ""), exchanges: open.slice(-EXCHANGES_MAX) });
      open = [];
    } else if (e.type === "user" && !e.isMeta && !e.isCompactSummary) {
      const t = textOf(e.message?.content);
      if (!isPrompt(t)) continue;
      close();
      cur = { at: String(e.timestamp ?? ""), ask: t.slice(0, ASK_MAX), reply: "" };
    } else if (e.type === "assistant" && cur) {
      // One entry per content block; the reply is the text of the last assistant message of the turn.
      const id = String(e.message?.id ?? ""), t = textOf(e.message?.content);
      if (!t) continue;
      cur.reply = (id === lastMsg && cur.reply ? `${cur.reply}\n${t}` : t).slice(0, REPLY_MAX);
      lastMsg = id;
    }
  }
  close();
  const out = { key, recaps, tail: open.slice(-EXCHANGES_MAX) };
  cache.set(file, out);
  return out;
}

const lead = (x: Exchange[]) => (x.at(-1)?.reply ?? "").split("\n").find((l) => l.trim())?.trim() ?? "";

// The agent's recaps, oldest first, across the sessions its events name (the last `shown`), plus
// the exchanges after its newest recap as a last box with no recap yet. Sessions with no recap at
// all are left out (`covered` names the rest): the view shows their turns from events.jsonl instead.
export function recapsOf(sessions: string[], shown: number): { recaps: Recap[]; covered: string[] } {
  const all: Recap[] = [], covered: string[] = [];
  let newest: Recap | null = null;
  for (const session of sessions) {
    const f = transcriptOf(session);
    if (!f) continue;
    let p: Parsed;
    try { p = parse(f); } catch { continue; }
    if (!p.recaps.length) continue;
    covered.push(session);
    all.push(...p.recaps.map((r) => ({ at: r.at, day: r.day, text: r.text, session, n: r.exchanges.length, lead: lead(r.exchanges), ageMin: ago(r.at) })));
    const t = p.tail.at(-1);
    if (t && (!newest || t.at > newest.at)) newest = { at: t.at, day: dayOf(t.at), text: "", session, n: p.tail.length, lead: lead(p.tail), ageMin: ago(t.at) };
  }
  all.sort((x, y) => x.at.localeCompare(y.at));
  if (newest && newest.at > (all.at(-1)?.at ?? "")) all.push(newest);
  return { recaps: all.slice(-shown), covered };
}

// One box's turns, for the click: the recap at `at` in `session` (or, with at "", the turns after the newest).
export function exchangesOf(session: string, at: string): Exchange[] | null {
  const f = transcriptOf(session);
  if (!f) return null;
  const p = parse(f);
  if (!at) return p.tail;
  return p.recaps.find((r) => r.at === at)?.exchanges ?? (p.tail.at(-1)?.at === at ? p.tail : null);
}
