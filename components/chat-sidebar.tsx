"use client";

import { FileText, LogOut, MessageSquarePlus } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface SidebarChatItem {
  id: string;
  title: string;
}

interface ChatSidebarProps {
  activeChatId: string | null;
  groupedSessions: { label: string; items: SidebarChatItem[] }[];
  onNewChat: () => void;
  onSelectChat: (chatId: string) => void;
  onLogout: () => void;
}

export function ChatSidebar({
  activeChatId,
  groupedSessions,
  onNewChat,
  onSelectChat,
  onLogout,
}: ChatSidebarProps) {
  return (
    <aside className="flex h-full w-64 flex-shrink-0 flex-col border-r border-white/10 bg-zinc-950/90 backdrop-blur-xl">
      <div className="border-b border-white/10 px-4 py-5">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-600/20 ring-1 ring-violet-500/40">
            <FileText className="h-5 w-5 text-violet-400" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">PDF Assistant</p>
            <p className="text-xs text-zinc-500">RAG Chat</p>
          </div>
        </div>
      </div>

      <div className="p-3">
        <button
          type="button"
          onClick={onNewChat}
          className="flex w-full items-center gap-2 rounded-lg bg-violet-600/20 px-3 py-2.5 text-sm font-medium text-violet-200 ring-1 ring-violet-500/30 transition hover:bg-violet-600/30"
        >
          <MessageSquarePlus className="h-4 w-4" />
          New Chat
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-3">
        {groupedSessions.map((group) => (
          <div key={group.label} className="mb-4">
            <p className="mb-2 px-2 text-xs font-medium uppercase tracking-wide text-zinc-500">
              {group.label}
            </p>
            <div className="space-y-1">
              {group.items.map((session) => (
                <motion.button
                  key={session.id}
                  type="button"
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={() => onSelectChat(session.id)}
                  className={cn(
                    "w-full rounded-lg px-3 py-2 text-left text-sm transition",
                    activeChatId === session.id
                      ? "bg-violet-600/25 text-violet-100 ring-1 ring-violet-500/40"
                      : "text-zinc-300 hover:bg-white/5"
                  )}
                >
                  <p className="truncate font-medium">{session.title}</p>
                </motion.button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-white/10 p-3">
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-zinc-400 transition hover:bg-white/5 hover:text-zinc-200"
          onClick={onLogout}
        >
          <LogOut className="h-4 w-4" />
          Logout
        </button>
      </div>
    </aside>
  );
}
