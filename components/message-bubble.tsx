"use client";

import ReactMarkdown from "react-markdown";
import { Bot, User } from "lucide-react";
import { cn } from "@/lib/utils";

interface MessageBubbleProps {
  role: "user" | "assistant";
  content: string;
  sources?: string[];
  timestamp?: Date;
}

export function MessageBubble({
  role,
  content,
  sources,
  timestamp,
}: MessageBubbleProps) {
  const isUser = role === "user";

  return (
    <div className={cn("mb-6 flex gap-3", isUser && "flex-row-reverse")}>
      <div
        className={cn(
          "flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full ring-1",
          isUser
            ? "bg-violet-600/20 ring-violet-500/40"
            : "bg-zinc-800 ring-white/10"
        )}
      >
        {isUser ? (
          <User className="h-4 w-4 text-violet-300" />
        ) : (
          <Bot className="h-4 w-4 text-zinc-300" />
        )}
      </div>

      <div className={cn("min-w-0 max-w-3xl", isUser && "flex flex-col items-end")}>
        <div
          className={cn(
            "rounded-2xl px-4 py-3",
            isUser
              ? "bg-violet-600 text-white"
              : "border border-white/10 bg-zinc-900/80 text-zinc-100"
          )}
        >
          {isUser ? (
            <p className="whitespace-pre-wrap break-words text-sm">{content}</p>
          ) : (
            <div className="prose prose-invert prose-sm max-w-none break-words [&_li]:my-1 [&_ol]:my-2 [&_p]:my-2 [&_strong]:text-violet-200 [&_ul]:my-2">
              <ReactMarkdown>{content}</ReactMarkdown>
            </div>
          )}

          {sources && sources.length > 0 && (
            <div className="mt-3 border-t border-white/10 pt-3">
              <p className="mb-1 text-xs font-medium text-zinc-400">Sources</p>
              <ul className="space-y-1">
                {sources.map((source, index) => (
                  <li key={index} className="truncate text-xs text-zinc-500">
                    {source}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {timestamp && (
          <p className="mt-1.5 px-1 text-xs text-zinc-500">
            {new Date(timestamp).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        )}
      </div>
    </div>
  );
}
