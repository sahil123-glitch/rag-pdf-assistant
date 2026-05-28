"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { MessageSquarePlus } from "lucide-react";
import { signOut } from "next-auth/react";
import { MessageBubble } from "@/components/message-bubble";
import { ChatSidebar } from "@/components/chat-sidebar";
import { ChatInputBar } from "@/components/chat-input-bar";
import { InlinePdfUpload } from "@/components/inline-pdf-upload";
import { Toast } from "@/components/ui/toast";
import { useChat } from "@/hooks/useChat";
import { useChats } from "@/hooks/useChats";

const QUICK_PROMPTS = [
  "Explain this concept",
  "Create a summary",
  "What are the key points?",
  "Help me understand",
];

export function ChatInterface() {
  const [uploadOpen, setUploadOpen] = useState(false);
  const [toastVisible, setToastVisible] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const {
    chats,
    activeChat,
    loading: chatsLoading,
    error: chatsError,
    createChat,
    selectChat,
    groupChatsByDate,
    markActiveChatUploaded,
    refresh,
  } = useChats();

  const { messages, loading, error, sendMessage, loadMessages, clearMessages } =
    useChat({
      chatId: activeChat?.id,
      onChatUpdated: () => {
        refresh();
      },
    });

  useEffect(() => {
    if (!activeChat) return;
    loadMessages(activeChat.messages);
  }, [activeChat?.id, loadMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    if (!chatsLoading && chats.length === 0 && !activeChat) {
      createChat().catch(console.error);
    }
  }, [chatsLoading, chats.length, activeChat, createChat]);

  const handleNewChat = async () => {
    try {
      await createChat();
      clearMessages();
    } catch (err) {
      console.error(err);
    }
  };

  const handleSelectChat = async (chatId: string) => {
    try {
      await selectChat(chatId);
    } catch (err) {
      console.error(err);
    }
  };

  const handleUploadSuccess = () => {
    markActiveChatUploaded();
    setToastVisible(true);
    setTimeout(() => setToastVisible(false), 3500);
  };

  const handleQuickPrompt = (prompt: string) => {
    if (!activeChat?.hasUploads) {
      setUploadOpen(true);
      return;
    }
    sendMessage(prompt);
  };

  const handleLogout = async () => {
    await signOut({ callbackUrl: "/login" });
  };

  const sidebarItems = groupChatsByDate().map((group) => ({
    label: group.label,
    items: group.items.map((chat) => ({
      id: chat.id,
      title: chat.title,
    })),
  }));

  if (chatsLoading && !activeChat) {
    return (
      <div className="flex h-screen items-center justify-center bg-black text-zinc-400">
        Loading chat...
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-black text-white">
      <ChatSidebar
        activeChatId={activeChat?.id ?? null}
        groupedSessions={sidebarItems}
        onNewChat={handleNewChat}
        onSelectChat={handleSelectChat}
        onLogout={handleLogout}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <h1 className="text-xl font-semibold">Chat</h1>
          <button
            type="button"
            onClick={handleNewChat}
            className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-1.5 text-sm text-zinc-300 transition hover:bg-white/5 hover:text-white"
          >
            <MessageSquarePlus className="h-4 w-4" />
            New Chat
          </button>
        </header>

        <main className="flex-1 overflow-y-auto px-4 py-6 md:px-8">
          <div className="mx-auto max-w-4xl">
            {chatsError && (
              <p className="mb-4 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">
                {chatsError}
              </p>
            )}

            {messages.length === 0 ? (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex min-h-[55vh] flex-col items-center justify-center text-center"
              >
                <h2 className="mb-2 text-3xl font-bold tracking-tight">
                  Chat with Your PDFs
                </h2>
                <p className="mb-8 text-zinc-400">
                  Upload your PDFs and ask anything.
                </p>

                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="mb-8 rounded-xl bg-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-900/40 transition hover:bg-violet-500"
                >
                  Upload PDFs
                </button>

                <div className="flex flex-wrap justify-center gap-2">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleQuickPrompt(prompt)}
                      className="rounded-full border border-white/10 bg-zinc-900/80 px-4 py-2 text-sm text-zinc-300 transition hover:border-violet-500/40 hover:text-violet-200"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </motion.div>
            ) : (
              <>
                {messages.map((message, index) => (
                  <MessageBubble
                    key={`${message.timestamp.toISOString()}-${index}`}
                    role={message.role}
                    content={message.content}
                    sources={message.sources}
                    timestamp={message.timestamp}
                  />
                ))}
                {loading && (
                  <div className="mb-6 flex gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-800">
                      <div className="h-2 w-2 animate-pulse rounded-full bg-violet-400" />
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-zinc-900/80 px-4 py-3">
                      <div className="flex gap-1">
                        <span className="h-2 w-2 animate-bounce rounded-full bg-zinc-500" />
                        <span className="h-2 w-2 animate-bounce rounded-full bg-zinc-500 [animation-delay:120ms]" />
                        <span className="h-2 w-2 animate-bounce rounded-full bg-zinc-500 [animation-delay:240ms]" />
                      </div>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </>
            )}
          </div>
        </main>

        <footer className="border-t border-white/10 px-4 py-4 md:px-8">
          {error && (
            <p className="mx-auto mb-3 max-w-4xl rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">
              {error}
            </p>
          )}
          {!activeChat?.hasUploads && (
            <p className="mx-auto mb-3 max-w-4xl text-center text-xs text-zinc-500">
              Upload 1 or more PDFs to start asking questions.
            </p>
          )}
          <ChatInputBar
            loading={loading}
            disabled={!activeChat?.id || !activeChat?.hasUploads}
            onSend={sendMessage}
            onOpenUpload={() => setUploadOpen(true)}
          />
        </footer>
      </div>

      {activeChat?.id && (
        <InlinePdfUpload
          open={uploadOpen}
          chatId={activeChat.id}
          onClose={() => setUploadOpen(false)}
          onUploadSuccess={handleUploadSuccess}
        />
      )}

      <Toast
        message="PDFs processed successfully"
        visible={toastVisible}
        onClose={() => setToastVisible(false)}
      />
    </div>
  );
}
