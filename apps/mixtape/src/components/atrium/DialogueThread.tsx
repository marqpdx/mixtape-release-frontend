"use client";

import { Children, useEffect, useRef, useState, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Box, Button, Flex, IconButton, Stack, Text, Textarea } from "@chakra-ui/react";
import { IconArrowDown, IconArrowUp, IconCheck, IconFileText } from "@tabler/icons-react";
import { useColorModeValue } from "@components/ui/color-mode";
import { useAuth } from "@/lib/auth/AuthContext";
import { useCreateMillDraft } from "@mixtape/api/hooks/workbench";
import { toaster } from "@mixtape/core/lib/toaster";
import { useUpdateCheckpoint, type ExchangeEntry } from "@mixtape/api/hooks/atrium";
import { DIALOGUE_PROVIDERS } from "@mixtape/core/types/atriumTypes";

interface DialogueThreadProps {
  entries: ExchangeEntry[];
  streaming: boolean;
  error: string | null;
  sessionTitle?: string;
  dialogueId?: string;
  /** Show "Save as draft" on replies (Atrium). Off where a reply is not a note to keep, such as the Course interview. */
  allowSaveDraft?: boolean;
  /** Show the agent's replies as formatted text, not raw Markdown. Off in Atrium chat, on in the Course interview. */
  renderMarkdown?: boolean;
}

// Shared markdown body styles — used by AtriumDocCard
const mdDocCss = {
  fontSize: "0.9375rem",
  lineHeight: "1.7",
  "& p": { marginBottom: "0.6rem" },
  "& p:last-child": { marginBottom: 0 },
  "& h1": { fontSize: "1.125rem", fontWeight: "700", marginTop: "1rem", marginBottom: "0.35rem" },
  "& h2": { fontSize: "1.0625rem", fontWeight: "700", marginTop: "0.9rem", marginBottom: "0.3rem" },
  "& h3, & h4": { fontSize: "1rem", fontWeight: "600", marginTop: "0.75rem", marginBottom: "0.25rem" },
  "& h1:first-of-type, & h2:first-of-type, & h3:first-of-type": { marginTop: 0 },
  "& ul, & ol": { paddingLeft: "1.4rem", marginBottom: "0.6rem" },
  "& li": { marginBottom: "0.3rem" },
  "& code": { fontFamily: "monospace", fontSize: "0.85rem", padding: "1px 4px", borderRadius: "3px", opacity: 0.85 },
  "& pre": { fontFamily: "monospace", fontSize: "0.85rem", padding: "0.65rem 0.75rem", borderRadius: "6px", overflowX: "auto", marginBottom: "0.6rem", opacity: 0.9 },
  "& blockquote": { borderLeft: "3px solid currentColor", paddingLeft: "0.8rem", opacity: 0.7, fontStyle: "italic", marginBottom: "0.5rem" },
  "& strong": { fontWeight: "700" },
  "& em": { fontStyle: "italic" },
  "& a": { textDecoration: "underline", opacity: 0.85 },
  "& hr": { borderColor: "currentColor", opacity: 0.15, marginTop: "0.75rem", marginBottom: "0.75rem" },
  "& table": { width: "100%", borderCollapse: "collapse", marginBottom: "0.6rem", fontSize: "0.875rem" },
  "& th, & td": { padding: "0.3rem 0.6rem", borderWidth: "1px", borderStyle: "solid", borderColor: "inherit", textAlign: "left" },
  "& th": { fontWeight: "600", opacity: 0.85 },
};

// Markdown inside a chat bubble (the Course interview): the document styles, loosened. More air between
// paragraphs and list items, and a block quote that reads as "the text being proposed" (upright, tinted,
// full strength) instead of the document card's faded italic.
const mdChatCss = {
  ...mdDocCss,
  lineHeight: "1.65",
  "& p": { marginBottom: "1rem" },
  "& p:last-child": { marginBottom: 0 },
  "& ul, & ol": { paddingLeft: "1.4rem", marginBottom: "1rem" },
  "& li": { marginBottom: "0.5rem" },
  "& blockquote": {
    borderLeft: "3px solid rgba(128,128,128,0.55)",
    background: "rgba(128,128,128,0.10)",
    borderRadius: "0 4px 4px 0",
    padding: "0.6rem 0.9rem",
    margin: "0.25rem 0 1rem",
    fontStyle: "normal",
    opacity: 1,
  },
  "& blockquote p:last-child": { marginBottom: 0 },
};

// A paragraph that starts with "[draft]" is the agent proposing text for the author's files. It is shown
// offset and tinted, under a small "Suggestion" label, so it reads apart from the talk around it. The
// text is shown as written, [draft] marker included, so what is copied is what would be filed.
function SuggestionParagraph({ children }: { children: ReactNode }) {
  const accent = useColorModeValue("blue.400", "blue.300");
  const tint = useColorModeValue("blue.50", "whiteAlpha.100");
  const labelColor = useColorModeValue("blue.700", "blue.200");
  return (
    <Box
      className="eb-suggestion"
      ml={4}
      mb={4}
      px={4}
      py={3}
      borderLeftWidth="3px"
      borderLeftColor={accent}
      bg={tint}
      borderRadius="0 md md 0"
    >
      <Text fontSize="xs" fontWeight="semibold" letterSpacing="wide" textTransform="uppercase" color={labelColor} mb={1}>
        Suggestion
      </Text>
      <Box>{children}</Box>
    </Box>
  );
}

// The agent may quote its draft (a line starting with ">"). The Suggestion box already sets it apart, so a
// quote that holds one is shown without the quote's own indent and tint, or it would be offset twice.
const interviewMdComponents: Components = {
  blockquote({ node, children, ...rest }) {
    const holdsDraft = node?.children.some(
      (child) =>
        child.type === "element" &&
        child.tagName === "p" &&
        child.children[0]?.type === "text" &&
        child.children[0].value.trimStart().startsWith("[draft]"),
    );
    return holdsDraft ? <>{children}</> : <blockquote {...rest}>{children}</blockquote>;
  },
  p({ node: _node, children, ...rest }) {
    const first = Children.toArray(children)[0];
    if (typeof first === "string" && first.trimStart().startsWith("[draft]")) {
      return <SuggestionParagraph>{children}</SuggestionParagraph>;
    }
    return <p {...rest}>{children}</p>;
  },
};

function AtriumDocCard({ entry, sessionTitle, allowSaveDraft = true }: { entry: ExchangeEntry; sessionTitle?: string; allowSaveDraft?: boolean }) {
  const { user } = useAuth();
  const { mutateAsync: createDraft, isPending } = useCreateMillDraft();
  const [promoted, setPromoted] = useState(false);

  const cardBg = useColorModeValue("white", "gray.850");
  const borderColor = useColorModeValue("gray.200", "gray.650");
  const headerBg = useColorModeValue("gray.50", "gray.800");
  const titleColor = useColorModeValue("gray.900", "gray.50");
  const bodyColor = useColorModeValue("gray.700", "gray.200");
  const iconColor = useColorModeValue("gray.400", "gray.500");
  const actionColor = useColorModeValue("gray.400", "gray.500");

  async function handlePromote() {
    if (!user) return;
    try {
      await createDraft({
        sponsor_type: "user",
        sponsor_id: user.id,
        content_profile: "note",
        title: entry.document_title || sessionTitle || "Atrium document",
        grist_body: entry.content,
        source_type: "atrium",
        source_id: entry.id ?? "",
      });
      setPromoted(true);
      toaster.create({
        title: "Saved to drafts",
        description: "Find it in your Workbench to continue shaping it.",
        type: "success",
        duration: 3000,
      });
    } catch (err) {
      toaster.create({
        title: "Failed to save draft",
        description: err instanceof Error ? err.message : "Unknown error",
        type: "error",
        duration: 4000,
      });
    }
  }

  return (
    <Box
      className="adc-root"
      borderWidth="1px"
      borderColor={borderColor}
      borderRadius="lg"
      overflow="hidden"
      bg={cardBg}
      alignSelf="stretch"
    >
      {/* Header: icon + title + promote action */}
      <Flex
        className="adc-header"
        px={4}
        py={2.5}
        align="center"
        gap={2}
        bg={headerBg}
        borderBottomWidth="1px"
        borderColor={borderColor}
      >
        <IconFileText size={14} color={iconColor} />
        <Text
          className="adc-title"
          fontSize="sm"
          fontWeight="700"
          color={titleColor}
          flex="1"
          lineClamp={1}
        >
          {entry.document_title || "Document"}
        </Text>
        {allowSaveDraft && (
          <IconButton
            aria-label={promoted ? "Saved to drafts" : "Save as draft"}
            size="2xs"
            variant="ghost"
            color={promoted ? "green.500" : actionColor}
            onClick={handlePromote}
            loading={isPending}
            disabled={promoted || !entry.content}
          >
            {promoted ? <IconCheck size={12} /> : <IconFileText size={12} />}
          </IconButton>
        )}
      </Flex>

      {/* Markdown body */}
      <Box
        className="adc-body"
        px={4}
        py={4}
        color={bodyColor}
        css={mdDocCss}
      >
        <ReactMarkdown remarkPlugins={[remarkGfm]}>
          {entry.content}
        </ReactMarkdown>
      </Box>
    </Box>
  );
}

// Why a reply stopped, by code (the server sends the same reasons while streaming).
const REPLY_STOP_TEXT: Record<string, string> = {
  runtime_missing: "Connect your AI account in Settings → AI accounts to use this agent.",
  runtime_not_ready: "Your AI account needs signing in again: Settings → AI accounts.",
  mode_not_allowed: "Atrium isn't turned on for your AI account.",
  provider_not_supported: "That agent isn't available in Atrium.",
  failed: "The agent stopped before finishing. Your message is saved; try again.",
};

/** A compact: the Dialogue so far, summarized. Later replies start from it; the person may edit it. */
function CheckpointCard({ entry, dialogueId }: { entry: ExchangeEntry; dialogueId?: string }) {
  const borderColor = useColorModeValue("blue.200", "blue.700");
  const labelColor = useColorModeValue("blue.600", "blue.300");
  const cardBg = useColorModeValue("blue.50", "blue.950");
  const stopColor = useColorModeValue("red.500", "red.400");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(entry.content);
  const { mutateAsync: save, isPending } = useUpdateCheckpoint();
  const writing = entry.status === "pending" || entry.status === "streaming";

  async function handleSave() {
    if (!dialogueId || !entry.id || !draft.trim()) return;
    await save({ sessionId: dialogueId, entryId: entry.id, content: draft.trim() });
    setEditing(false);
  }

  return (
    <Box borderWidth="1px" borderStyle="dashed" borderColor={borderColor} bg={cardBg} borderRadius="md" px={4} py={3}>
      <Flex align="center" justify="space-between" mb={1}>
        <Box>
          <Text fontSize="xs" fontWeight="semibold" color={labelColor} textTransform="uppercase" letterSpacing="wider">
            Checkpoint
          </Text>
          <Text fontSize="xs" color={labelColor}>
            A summary of the Dialogue up to here. From now on, replies read this summary instead of everything above it; edit it to change what they remember.
          </Text>
        </Box>
        {entry.status === "done" && !editing && entry.id && dialogueId && (
          <Button size="2xs" variant="ghost" onClick={() => { setDraft(entry.content); setEditing(true); }}>Edit</Button>
        )}
      </Flex>
      {editing ? (
        <>
          <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={8} fontSize="sm" />
          <Flex gap={2} mt={2} justify="flex-end">
            <Button size="xs" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
            <Button size="xs" colorPalette="blue" onClick={handleSave} loading={isPending} disabled={!draft.trim()}>Save</Button>
          </Flex>
        </>
      ) : (
        <Text fontSize="sm" whiteSpace="pre-wrap">
          {writing ? "Summarizing the Dialogue so far…" : entry.content}
        </Text>
      )}
      {entry.status === "failed" && (
        <Text fontSize="sm" color={stopColor} mt={1}>
          {REPLY_STOP_TEXT[entry.error_code ?? ""] ?? "The summary stopped before finishing; try Compact again."}
        </Text>
      )}
    </Box>
  );
}

function EntryBubble({ entry, sessionTitle, allowSaveDraft = true, renderMarkdown = false }: { entry: ExchangeEntry; sessionTitle?: string; allowSaveDraft?: boolean; renderMarkdown?: boolean }) {
  const isUser = entry.role === "user";
  const userBg = "var(--theme-accent-soft)";
  const assistantBg = useColorModeValue("gray.100", "gray.700");
  const userText = "var(--theme-text)";
  const assistantText = useColorModeValue("gray.800", "gray.100");
  const actionColor = useColorModeValue("gray.400", "gray.500");
  const stopColor = useColorModeValue("red.500", "red.400");
  const speakerLabel = entry.speaker
    ? DIALOGUE_PROVIDERS.find((p) => p.value === entry.speaker)?.label ?? null
    : null;

  const { user } = useAuth();
  const { mutateAsync: createDraft, isPending } = useCreateMillDraft();
  const [promoted, setPromoted] = useState(false);

  async function handlePromote() {
    if (!user) return;
    try {
      await createDraft({
        sponsor_type: "user",
        sponsor_id: user.id,
        content_profile: "note",
        title: sessionTitle || "Atrium note",
        grist_body: entry.content,
        source_type: "atrium",
        source_id: entry.id ?? "",
      });
      setPromoted(true);
      toaster.create({
        title: "Saved to drafts",
        description: "Find it in your Workbench to continue shaping it.",
        type: "success",
        duration: 3000,
      });
    } catch (err) {
      toaster.create({
        title: "Failed to save draft",
        description: err instanceof Error ? err.message : "Unknown error",
        type: "error",
        duration: 4000,
      });
    }
  }

  return (
    <Box alignSelf={isUser ? "flex-end" : "flex-start"} maxW="85%" position="relative">
      <Box
        bg={isUser ? userBg : assistantBg}
        color={isUser ? userText : assistantText}
        px={4}
        py={3}
        borderRadius={isUser ? "lg lg sm lg" : "lg lg lg sm"}
      >
        {!isUser && speakerLabel && (
          <Text fontSize="xs" fontWeight="semibold" color={actionColor} mb={1}>
            {speakerLabel}
          </Text>
        )}
        {renderMarkdown && !isUser && entry.content ? (
          <Box className="eb-markdown" css={mdChatCss}>
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={interviewMdComponents}>{entry.content}</ReactMarkdown>
          </Box>
        ) : (
          <Text fontSize="md" whiteSpace="pre-wrap">
            {entry.content || (!isUser && (entry.status === "pending" || entry.status === "streaming") ? "…" : "")}
          </Text>
        )}
        {!isUser && entry.status === "failed" && (
          <Text fontSize="sm" color={stopColor} mt={entry.content ? 2 : 0}>
            {REPLY_STOP_TEXT[entry.error_code ?? ""] ?? REPLY_STOP_TEXT.failed}
          </Text>
        )}
      </Box>
      {allowSaveDraft && !isUser && entry.content && (
        <IconButton
          aria-label={promoted ? "Saved to drafts" : "Save as draft"}
          size="2xs"
          variant="ghost"
          mt={1}
          color={promoted ? "green.500" : actionColor}
          onClick={handlePromote}
          loading={isPending}
          disabled={promoted}
        >
          {promoted ? <IconCheck size={12} /> : <IconFileText size={12} />}
        </IconButton>
      )}
    </Box>
  );
}

export function DialogueThread({ entries, streaming, error, sessionTitle, dialogueId, allowSaveDraft = true, renderMarkdown = false }: DialogueThreadProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const errorColor = useColorModeValue("red.500", "red.400");
  const scrollBtnColor = useColorModeValue("gray.400", "gray.500");
  const userScrolledUp = useRef(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    function onScroll() {
      const el = containerRef.current;
      if (!el) return;
      userScrolledUp.current = el.scrollHeight - el.scrollTop - el.clientHeight > 80;
    }
    container.addEventListener("scroll", onScroll, { passive: true });
    return () => container.removeEventListener("scroll", onScroll);
  }, []);

  // Auto-scroll to bottom when new entries arrive (unless user scrolled up)
  useEffect(() => {
    if (!userScrolledUp.current) {
      const el = containerRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    }
  }, [entries, streaming]);

  // Scroll to bottom on initial mount
  useEffect(() => {
    const el = containerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  if (!entries.length && !error) return null;

  return (
    <Box flex="1" minH="0" display="flex" flexDirection="column" position="relative">
      <Box ref={containerRef} flex="1" minH="0" overflowY="auto" px={1} pb={2}>
        <Stack gap={3} direction="column">
          {entries.map((e, i) =>
            e.entry_type === "checkpoint" ? (
              <CheckpointCard key={e.id ?? i} entry={e} dialogueId={dialogueId} />
            ) : e.role === "assistant" && e.entry_type === "document" ? (
              <AtriumDocCard key={e.id ?? i} entry={e} sessionTitle={sessionTitle} allowSaveDraft={allowSaveDraft} />
            ) : (
              <EntryBubble key={e.id ?? i} entry={e} sessionTitle={sessionTitle} allowSaveDraft={allowSaveDraft} renderMarkdown={renderMarkdown} />
            )
          )}
          {/* A stopped reply already says why in its own bubble. */}
          {error && entries[entries.length - 1]?.status !== "failed" && (
            <Text fontSize="sm" color={errorColor} px={1}>
              {error}
            </Text>
          )}
        </Stack>
        <div ref={bottomRef} />
      </Box>

      {/* Scroll nav buttons */}
      <Flex
        position="absolute"
        right={2}
        bottom={3}
        flexDirection="column"
        gap={1}
        zIndex={5}
        opacity={0.5}
        _hover={{ opacity: 1 }}
        transition="opacity 0.15s"
      >
        <IconButton
          aria-label="Scroll to top"
          size="2xs"
          variant="ghost"
          color={scrollBtnColor}
          onClick={() => { if (containerRef.current) containerRef.current.scrollTop = 0; }}
        >
          <IconArrowUp size={11} />
        </IconButton>
        <IconButton
          aria-label="Scroll to bottom"
          size="2xs"
          variant="ghost"
          color={scrollBtnColor}
          onClick={() => { if (containerRef.current) containerRef.current.scrollTop = containerRef.current.scrollHeight; }}
        >
          <IconArrowDown size={11} />
        </IconButton>
      </Flex>
    </Box>
  );
}
