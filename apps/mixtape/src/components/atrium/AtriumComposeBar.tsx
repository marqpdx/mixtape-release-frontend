"use client";

import { KeyboardEvent, useEffect, useRef, useState } from "react";
import { Box, Flex, Spinner, Textarea } from "@chakra-ui/react";
import { IconSend } from "@tabler/icons-react";
import { useColorModeValue } from "@components/ui/color-mode";

interface AtriumComposeBarProps {
  onSend: (message: string) => void;
  disabled?: boolean;
  streaming?: boolean;
  /** For a surface that is not general Atrium chat (the Course interview), its own label and hint. */
  ariaLabel?: string;
  placeholder?: string;
  /** Each time a new object is passed: focus the box, and if it has text, put that text in the box first. */
  prefill?: { text?: string };
}

export function AtriumComposeBar({ onSend, disabled, streaming, ariaLabel = "Message Atrium", placeholder = "Ask anything… or /find, /add (Enter to send, Shift+Enter for new line)", prefill }: AtriumComposeBarProps) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bgColor = useColorModeValue("white", "gray.800");
  const borderColor = useColorModeValue("gray.200", "gray.600");
  const iconColor = useColorModeValue("blue.500", "blue.300");
  const disabledColor = useColorModeValue("gray.300", "gray.600");

  useEffect(() => {
    if (!prefill) return;
    if (prefill.text !== undefined) setValue(prefill.text);
    // After the new text is in the box: fit the box to it (up to its maximum), focus it, cursor at the end.
    setTimeout(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }, 0);
  }, [prefill]);

  const canSend = value.trim().length > 0 && !disabled && !streaming;

  function handleSend() {
    const msg = value.trim();
    if (!msg || !canSend) return;
    setValue("");
    if (textareaRef.current) textareaRef.current.style.height = "";
    onSend(msg);
    setTimeout(() => textareaRef.current?.focus(), 0);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <Box
      bg={bgColor}
      borderWidth="1px"
      borderColor={borderColor}
      borderRadius="lg"
      px={4}
      py={3}
    >
      <Flex align="flex-end" gap={3}>
        <Textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-label={ariaLabel}
          placeholder={placeholder}
          rows={1}
          resize="none"
          border="none"
          outline="none"
          _focus={{ boxShadow: "none" }}
          fontSize="md"
          flex="1"
          disabled={disabled || streaming}
          minH="36px"
          maxH="160px"
          overflow="auto"
        />
        <Box
          as="button"
          onClick={handleSend}
          aria-disabled={!canSend}
          _disabled={{ cursor: "not-allowed" }}
          color={canSend ? iconColor : disabledColor}
          cursor={canSend ? "pointer" : "not-allowed"}
          flexShrink={0}
          mb={1}
          transition="color 0.15s"
          _hover={{ color: canSend ? "blue.600" : disabledColor }}
        >
          {streaming ? <Spinner size="sm" /> : <IconSend size={18} />}
        </Box>
      </Flex>
    </Box>
  );
}
