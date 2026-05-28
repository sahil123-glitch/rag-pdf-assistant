"use client";

import { useState, useCallback, useRef } from "react";
import { ChatResponsePayload } from "@/types";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  sources?: string[];
  timestamp: Date;
}

interface UseChatOptions {
  chatId?: string;
  onChatUpdated?: () => void;
}

export function useChat(options: UseChatOptions = {}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const chatId = options.chatId;

  const loadMessages = useCallback((nextMessages: ChatMessage[]) => {
    setMessages(nextMessages);
    setError(null);
  }, []);

  const sendMessage = useCallback(
    async (query: string) => {
      if (!query.trim() || !chatId) return;

      setError(null);
      setLoading(true);

      const userMessage: ChatMessage = {
        role: "user",
        content: query,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, userMessage]);

      try {
        abortControllerRef.current = new AbortController();

        const response = await fetch("/api/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            query: query.trim(),
            chatId,
          }),
          signal: abortControllerRef.current.signal,
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Failed to send message");
        }

        const chatResponse: ChatResponsePayload = data.data;

        const assistantMessage: ChatMessage = {
          role: "assistant",
          content: chatResponse.text,
          sources: chatResponse.sources,
          timestamp: new Date(),
        };

        setMessages((prev) => [...prev, assistantMessage]);

        if (options.onChatUpdated) {
          options.onChatUpdated();
        }
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : "An error occurred";

        if (errorMessage !== "The operation was aborted.") {
          setError(errorMessage);

          const errorMessage_: ChatMessage = {
            role: "assistant",
            content: `Sorry, I encountered an error: ${errorMessage}. Please try again.`,
            timestamp: new Date(),
          };
          setMessages((prev) => [...prev, errorMessage_]);
        }
      } finally {
        setLoading(false);
      }
    },
    [chatId, options]
  );

  const clearMessages = useCallback(() => {
    setMessages([]);
    setError(null);
  }, []);

  const cancelMessage = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  }, []);

  return {
    messages,
    loading,
    error,
    sendMessage,
    clearMessages,
    loadMessages,
    cancelMessage,
  };
}
