import { Suspense } from 'react';
import ChatApp from '@/components/chat/chat-app';

export const metadata = { title: 'Chat · PDF Assistant' };

export default function ChatPage() {
  return (
    <Suspense>
      <ChatApp />
    </Suspense>
  );
}
