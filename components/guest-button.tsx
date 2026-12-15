'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function GuestButton({ className = 'btn-secondary', label = 'Try it as a guest' }: { className?: string; label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <span className="inline-flex flex-col">
      <button
        className={className}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          const res = await fetch('/api/auth/guest', { method: 'POST' });
          if (res.ok) {
            router.push('/chat');
            router.refresh();
          } else {
            setError((await res.json().catch(() => ({}))).error ?? 'Could not start a guest session');
            setBusy(false);
          }
        }}
      >
        {busy ? 'Starting…' : label}
      </button>
      {error && <span className="mt-2 text-xs text-rose-600">{error}</span>}
    </span>
  );
}
