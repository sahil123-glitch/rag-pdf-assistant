"use client";

import { useCallback, useEffect, useState } from "react";
import { ChatListItem } from "@/types";
import { ChatMessage } from "@/hooks/useChat";

export interface ActiveChat {
  id: string;
  title: string;
  ragSessionId: string;
  hasUploads: boolean;
  messages: ChatMessage[];
}

export function useChats() {
  const [chats, setChats] = useState<ChatListItem[]>([]);
  const [activeChat, setActiveChat] = useState<ActiveChat | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadChats = useCallback(async () => {
    const response = await fetch("/api/chats");
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || "Failed to load chats");
    }
    setChats(data.data as ChatListItem[]);
  }, []);

  const loadChat = useCallback(async (chatId: string) => {
    const response = await fetch(`/api/chats/${chatId}`);
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || "Failed to load chat");
    }

    const chat = data.data as {
      id: string;
      title: string;
      ragSessionId: string;
      hasUploads: boolean;
      messages: Array<{
        role: "user" | "assistant";
        content: string;
        sources?: string[];
        timestamp: string;
      }>;
    };

    setActiveChat({
      id: chat.id,
      title: chat.title,
      ragSessionId: chat.ragSessionId,
      hasUploads: chat.hasUploads,
      messages: chat.messages.map((message) => ({
        role: message.role,
        content: message.content,
        sources: message.sources,
        timestamp: new Date(message.timestamp),
      })),
    });
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await loadChats();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load chats");
    } finally {
      setLoading(false);
    }
  }, [loadChats]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const createChat = useCallback(async () => {
    const response = await fetch("/api/chats", { method: "POST" });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || "Failed to create chat");
    }

    const chat = data.data as ChatListItem;
    setChats((prev) => [
      {
        id: chat.id,
        title: chat.title || "New Chat",
        ragSessionId: chat.ragSessionId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        hasUploads: false,
      },
      ...prev,
    ]);

    setActiveChat({
      id: chat.id,
      title: chat.title || "New Chat",
      ragSessionId: chat.ragSessionId,
      hasUploads: false,
      messages: [],
    });

    return chat.id;
  }, []);

  const selectChat = useCallback(
    async (chatId: string) => {
      await loadChat(chatId);
    },
    [loadChat]
  );

  const groupChatsByDate = useCallback(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    const groups: { label: string; items: ChatListItem[] }[] = [
      { label: "Today", items: [] },
      { label: "Yesterday", items: [] },
      { label: "Older", items: [] },
    ];

    for (const chat of chats) {
      const updated = new Date(chat.updatedAt);
      updated.setHours(0, 0, 0, 0);
      if (updated.getTime() === today.getTime()) {
        groups[0].items.push(chat);
      } else if (updated.getTime() === yesterday.getTime()) {
        groups[1].items.push(chat);
      } else {
        groups[2].items.push(chat);
      }
    }

    return groups.filter((group) => group.items.length > 0);
  }, [chats]);

  const setActiveMessages = useCallback((messages: ChatMessage[]) => {
    setActiveChat((prev) => (prev ? { ...prev, messages } : prev));
  }, []);

  const markActiveChatUploaded = useCallback(() => {
    setActiveChat((prev) => (prev ? { ...prev, hasUploads: true } : prev));
    setChats((prev) =>
      prev.map((chat) =>
        chat.id === activeChat?.id ? { ...chat, hasUploads: true } : chat
      )
    );
  }, [activeChat?.id]);

  const updateChatInList = useCallback((chatId: string, title: string) => {
    setChats((prev) =>
      prev.map((chat) =>
        chat.id === chatId ? { ...chat, title, updatedAt: new Date().toISOString() } : chat
      )
    );
    setActiveChat((prev) =>
      prev && prev.id === chatId ? { ...prev, title } : prev
    );
  }, []);

  return {
    chats,
    activeChat,
    loading,
    error,
    refresh,
    createChat,
    selectChat,
    groupChatsByDate,
    setActiveMessages,
    markActiveChatUploaded,
    updateChatInList,
    setChats,
  };
}
