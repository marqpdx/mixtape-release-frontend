// apps/mixtape/src/components/earthlab/course-blank-page/CourseInterviewPanel.tsx
//
// The Course interview (build plan unit D1, read-only): a Dialogue in the Course Blank Page's editing
// pane in which the agent reads a copy of the Course's trial files and asks the questions. It reuses
// Atrium's Dialogue as it is (DialogueThread, AtriumComposeBar, useAtriumExchange); the Dialogue is the
// Course's interview, found or opened through the Course's own endpoint. Nothing here writes to a file:
// the agent only reads, and says what it would change. Shown only when the server turned the interview
// on for this Course. The interview's summary (phase, Dialogue) is loaded by the work area and shared with
// the Outline; this panel reports where the interview is (the hidden [at:] and [settled:] lines) back to it.
// puddlejump zz/build-plan-course-interview-in-mixtape-2026-12-09.md.

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Box, Button, Heading, HStack, Spinner, Text, Wrap } from "@chakra-ui/react";
import {
  openCourseInterview,
  setCourseInterviewPhase,
  type CourseInterview,
  type CourseInterviewChanges,
  type CourseInterviewPhase,
} from "@mixtape/api/clients/earthlab/earthlabApi";
import { useAtriumExchange } from "@mixtape/api/hooks/atrium";
import { DIALOGUE_PROVIDERS, type Dialogue } from "@mixtape/core/types/atriumTypes";
import { useAuth } from "@/lib/auth/AuthContext";
import { AtriumComposeBar } from "@/components/atrium/AtriumComposeBar";
import { DialogueThread } from "@/components/atrium/DialogueThread";
import { InterviewDiffList } from "./InterviewDiffList";
import {
  draftText,
  interviewProgress,
  NO_PROGRESS,
  SKIP_MESSAGE,
  splitReply,
  type InterviewChoice,
  type InterviewProgress,
} from "./interviewChoices";

interface Props {
  groupSlug: string;
  courseSlug: string;
  /** The interview's summary, loaded by the work area (null until loaded). */
  interview: CourseInterview | null;
  loadError: string | null;
  onInterviewChange: (interview: CourseInterview) => void;
  /** Where the interview is, from the agent's hidden lines; the work area hands it to the Outline. */
  onProgress: (progress: InterviewProgress) => void;
  /** What the agent has changed in its copy (null until loaded, or when the interview is read-only). */
  changes: CourseInterviewChanges | null;
  /** A reply has finished: the work area reloads the changes. */
  onTurnDone: () => void;
}

// What "Start the interview" sends for the author, so they need not type a first message. It shows in the
// thread as theirs. The agent's instructions already say what to do with it: read the files, begin with the Course.
const FIRST_MESSAGE = "Please read the course files, then start with the Course.";

/** The thread and composer for one interview Dialogue. Its own component, so the exchange hook is only used with a Dialogue. */
function InterviewThread({
  dialogue,
  kickoff,
  onProgress,
  changes,
  onTurnDone,
}: {
  dialogue: Dialogue;
  kickoff: boolean;
  onProgress: (progress: InterviewProgress) => void;
  changes: CourseInterviewChanges | null;
  onTurnDone: () => void;
}) {
  const { entries, streaming, error, send } = useAtriumExchange(dialogue);
  // Sent once, and only when this thread was just opened by the Start button, never for a Dialogue that already exists.
  const kickedOff = useRef(false);
  useEffect(() => {
    if (kickoff && !kickedOff.current) {
      kickedOff.current = true;
      void send(FIRST_MESSAGE);
    }
  }, [kickoff, send]);
  const { user } = useAuth();
  const [prefill, setPrefill] = useState<{ text?: string } | undefined>(undefined);

  // The agent's hidden last lines are not shown as text. The choices become buttons, and only the latest
  // reply, once it is finished and nothing is streaming, offers them.
  const { shown, choices, draft } = useMemo(() => {
    let latest: { choices: InterviewChoice[]; draft: string | null } = { choices: [], draft: null };
    const shown = entries.map((entry, i) => {
      if (entry.role === "user" || !entry.content) return entry;
      const { text, choices } = splitReply(entry.content);
      if (i === entries.length - 1) latest = { choices, draft: draftText(text) };
      return text === entry.content ? entry : { ...entry, content: text };
    });
    const last = entries[entries.length - 1];
    const ready = !streaming && last?.role !== "user" && last?.status === "done";
    return { shown, choices: ready ? latest.choices : [], draft: latest.draft };
  }, [entries, streaming]);

  // Where the interview is (the piece being asked about, what is settled so far), from the whole Dialogue,
  // reported to the Outline. Cleared when this thread goes away (another course, or the interview is reset).
  const progress = useMemo(() => interviewProgress(entries), [entries]);
  useEffect(() => { onProgress(progress); }, [progress, onProgress]);
  useEffect(() => () => onProgress(NO_PROGRESS), [onProgress]);

  // A reply has just finished: the agent may have changed files in its copy, so ask for the changes again.
  const wasStreaming = useRef(false);
  useEffect(() => {
    if (wasStreaming.current && !streaming) onTurnDone();
    wasStreaming.current = streaming;
  }, [streaming, onTurnDone]);
  // The files the latest reply changed (nothing is applied to the real folder: they are staged in the copy).
  const lastReply = [...entries].reverse().find((e) => e.role !== "user");
  const thisPass = lastReply && !streaming
    ? changes?.turns.find((t) => t.entry === lastReply.id)?.changes ?? []
    : [];

  // Waiting for the first reply of the interview: it is the slow one (the agent starts up and reads the
  // files), so a new person is told, on the "Dialogue between" line. Not repeated for later replies.
  const waitingFirst = streaming && !entries.some((e) => e.role !== "user" && e.content);

  // Said once, here, so the agent need not use the person's name in its replies.
  const person = user?.first_name || user?.username || "you";
  const agent = DIALOGUE_PROVIDERS.find((p) => p.value === dialogue.ai_provider)?.label ?? "the agent";
  return (
    <Box>
      <HStack fontSize="xs" color="fg.muted" mb={2} gap={2}>
        <Text>Dialogue between {person} and {agent}</Text>
        {waitingFirst && (
          <HStack gap={1} role="status">
            <Spinner size="xs" />
            <Text>Accessing the course files. A reply will follow shortly.</Text>
          </HStack>
        )}
      </HStack>
      <Box maxH="420px" minH="120px" display="flex" flexDirection="column" overflow="hidden">
        {entries.length === 0 && !error && (
          <Text fontSize="sm" color="fg.muted" mb={2}>
            Say anything to begin. The agent reads the course files, then takes them one piece at a time,
            starting with the Course. It can read but not change them: it says what it would change and why.
          </Text>
        )}
        <DialogueThread
          entries={shown}
          streaming={streaming}
          error={error}
          sessionTitle={dialogue.title}
          dialogueId={dialogue.id}
          allowSaveDraft={false}
          renderMarkdown
        />
      </Box>
      {thisPass.length > 0 && (
        <Box className="cbp-interview-pass" mt={3}>
          <Text fontSize="xs" fontWeight="600" mb={1}>Changed this pass (staged in the copy; your files are not touched)</Text>
          <InterviewDiffList changes={thisPass} />
        </Box>
      )}
      {choices.length > 0 && (
        <Wrap className="cbp-interview-choices" gap={2} mt={3}>
          {choices.map((choice) => (
            <Button
              key={choice.label}
              size="sm"
              variant={choice.kind === "skip" ? "ghost" : "outline"}
              onClick={() => {
                if (choice.kind === "edit") setPrefill({ text: draft ?? "" });
                else if (choice.kind === "reply") setPrefill({});
                else if (choice.kind === "skip") void send(SKIP_MESSAGE);
                else void send(choice.label);
              }}
            >
              {choice.label}
            </Button>
          ))}
        </Wrap>
      )}
      <Box mt={2}>
        <AtriumComposeBar
          prefill={prefill}
          onSend={(message) => void send(message)}
          streaming={streaming}
          ariaLabel="Message the course interview"
          placeholder="Answer, or ask a question (Enter to send, Shift+Enter for a new line)"
        />
      </Box>
    </Box>
  );
}

export function CourseInterviewPanel({
  groupSlug,
  courseSlug,
  interview,
  loadError,
  onInterviewChange,
  onProgress,
  changes,
  onTurnDone,
}: Props) {
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [justOpened, setJustOpened] = useState(false);

  useEffect(() => {
    setError(null);
    setJustOpened(false);
  }, [groupSlug, courseSlug]);

  const open = useCallback(async () => {
    setOpening(true);
    try {
      const opened = await openCourseInterview(groupSlug, courseSlug);
      setJustOpened(!interview?.dialogue && !!opened.dialogue);
      onInterviewChange(opened);
      setError(null);
    } catch {
      setError("Could not open the interview.");
    } finally {
      setOpening(false);
    }
  }, [groupSlug, courseSlug, interview?.dialogue, onInterviewChange]);

  // The author's button, either way: "Interview done: go to Prep", and back again.
  const changePhase = useCallback(async (phase: CourseInterviewPhase) => {
    setSwitching(true);
    try {
      onInterviewChange(await setCourseInterviewPhase(groupSlug, courseSlug, phase));
      setError(null);
    } catch {
      setError("Could not change the phase.");
    } finally {
      setSwitching(false);
    }
  }, [groupSlug, courseSlug, onInterviewChange]);

  // Not turned on for this Course (or not loaded yet): show nothing, as the Packet does before it is opened.
  if (!interview?.enabled) {
    return loadError ? <Text fontSize="xs" color="red.500" mt={6}>{loadError}</Text> : null;
  }

  const phase = interview.phase;
  return (
    <Box className="cbp-interview" as="section" aria-labelledby="cbp-interview-title" mt={6}>
      <HStack justify="space-between" mb={2}>
        <Heading id="cbp-interview-title" size="sm">
          {phase === "prep" ? "Interview · Prep" : "Interview"}
        </Heading>
        {!interview.dialogue && (
          <Button size="xs" variant="outline" onClick={() => void open()} loading={opening}>
            Start the interview
          </Button>
        )}
        {interview.dialogue && phase === "interview" && (
          <Button size="xs" variant="outline" onClick={() => void changePhase("prep")} loading={switching}>
            Interview done: go to Prep
          </Button>
        )}
        {interview.dialogue && phase === "prep" && (
          <Button size="xs" variant="ghost" onClick={() => void changePhase("interview")} loading={switching}>
            Back to the interview
          </Button>
        )}
      </HStack>
      {(error || loadError) && <Text fontSize="xs" color="red.500" mb={2}>{error ?? loadError}</Text>}
      {interview.dialogue ? (
        <InterviewThread
          dialogue={interview.dialogue}
          kickoff={justOpened}
          onProgress={onProgress}
          changes={changes}
          onTurnDone={onTurnDone}
        />
      ) : (
        <Text fontSize="sm" color="fg.muted">
          An interview with an agent that reads this course&apos;s files and helps you finish them, a round at a time.
        </Text>
      )}
    </Box>
  );
}

export default CourseInterviewPanel;
