import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { fetchMessages } from '@mixtape/api/clients/chat/chatApi';
import type { Message } from '@mixtape/core/types/chatTypes';
import { messagingService } from '../services/messaging/messagingService';
import { pollWithBackoff } from '../services/polling/pollWithBackoff';

export type TranscriptPatch = Pick<Message, 'transcript_text' | 'transcript_status'>;

export function useChatTranscription(
  conversationId: string,
  messages: Message[],
  isConnected: boolean,
  isFocused: boolean,
) {
  const [patches, setPatches] = useState<Record<string, TranscriptPatch>>({});
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const pendingIds = JSON.stringify(messages.filter((message) =>
    message.message_type === 'voice' &&
    (patches[message.id]?.transcript_status ?? message.transcript_status) === 'pending',
  ).map((message) => message.id).sort());

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!isConnected || !isFocused) return;
    return messagingService.onTranscript((update) => {
      if (update.conversation_slug !== conversationId) return;
      setPatches((previous) => ({
        ...previous,
        [update.message_id]: {
          transcript_text: update.transcript,
          transcript_status: update.transcript_status ?? 'done',
        },
      }));
    });
  }, [conversationId, isConnected, isFocused]);

  useEffect(() => {
    const ids = new Set<string>(JSON.parse(pendingIds));
    if (!ids.size || !foreground || !isFocused) return;
    let cancelled = false;
    // Like Notebook, recover missed events with backoff. Pause offscreen and
    // in the background; transient request errors don't strand the transcript.
    void pollWithBackoff(async () => {
      const remaining = new Set(ids);
      const updates: Record<string, TranscriptPatch> = {};
      try {
        for (let offset = 0; remaining.size && !cancelled; offset += 100) {
          const page = await fetchMessages(conversationId, 100, offset);
          for (const message of page) {
            if (!remaining.delete(message.id)) continue;
            if (message.transcript_status !== 'pending') {
              updates[message.id] = {
                transcript_text: message.transcript_text,
                transcript_status: message.transcript_status,
              };
            }
          }
          if (page.length < 100) break;
        }
        if (!cancelled && Object.keys(updates).length) {
          setPatches((previous) => ({ ...previous, ...updates }));
        }
      } catch {
        // Retry on the next backoff interval, including after network loss.
      }
      return { done: cancelled || Object.keys(updates).length === ids.size };
    }, { isCancelled: () => cancelled, timeoutMs: Number.POSITIVE_INFINITY });
    return () => { cancelled = true; };
  }, [conversationId, pendingIds, foreground, isFocused]);

  return patches;
}
