export function generateChatTitle(firstMessage: string): string {
  const cleaned = firstMessage.trim().replace(/\s+/g, " ");
  if (!cleaned) return "New Chat";
  const words = cleaned.split(" ").slice(0, 6).join(" ");
  return words.length > 48 ? `${words.slice(0, 48)}...` : words;
}
