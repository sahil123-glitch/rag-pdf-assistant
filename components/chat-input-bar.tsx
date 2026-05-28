"use client";

import { Paperclip, Send } from "lucide-react";

interface ChatInputBarProps {
  disabled?: boolean;
  loading?: boolean;
  onSend: (message: string) => void;
  onOpenUpload: () => void;
}

export function ChatInputBar({
  disabled = false,
  loading = false,
  onSend,
  onOpenUpload,
}: ChatInputBarProps) {
  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const input = form.elements.namedItem("message") as HTMLInputElement;
    const value = input.value.trim();
    if (value) {
      onSend(value);
      input.value = "";
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto flex w-full max-w-4xl items-center gap-2 rounded-2xl border border-white/10 bg-zinc-900/90 px-3 py-2 shadow-xl backdrop-blur-md"
    >
      <button
        type="button"
        onClick={onOpenUpload}
        disabled={loading}
        className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/5 hover:text-violet-300"
        aria-label="Upload PDFs"
      >
        <Paperclip className="h-5 w-5" />
      </button>

      <input
        name="message"
        type="text"
        placeholder="Ask anything..."
        disabled={disabled || loading}
        className="flex-1 bg-transparent px-2 py-2 text-sm text-white outline-none placeholder:text-zinc-500"
        autoFocus
      />

      <button
        type="submit"
        disabled={disabled || loading}
        className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
        aria-label="Send message"
      >
        <Send className="h-4 w-4" />
      </button>
    </form>
  );
}
