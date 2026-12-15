'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Logo } from './logo';
import { GuestButton } from './guest-button';

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const router = useRouter();
  const params = useSearchParams();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isRegister = mode === 'register';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await fetch(`/api/auth/${mode}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(isRegister ? form : { email: form.email, password: form.password }),
    });
    if (res.ok) {
      const next = params.get('next');
      router.push(next?.startsWith('/') && !next.startsWith('//') ? next : '/chat');
      router.refresh();
    } else {
      setError((await res.json().catch(() => ({}))).error ?? 'Something went wrong');
      setBusy(false);
    }
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center text-2xl">
          <Logo />
        </div>
        <div className="card p-8">
          <h1 className="text-2xl font-bold tracking-tight">{isRegister ? 'Create your account' : 'Welcome back'}</h1>
          <p className="mt-1 text-sm text-slate-500">{isRegister ? 'Your PDFs and chats are private to you.' : 'Log in to continue chatting with your PDFs.'}</p>
          <form onSubmit={submit} className="mt-6 space-y-4">
            {error && <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 ring-1 ring-rose-200">{error}</p>}
            {isRegister && (
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-700">Name</span>
                <input className="input" required minLength={2} maxLength={60} autoComplete="name" value={form.name} onChange={set('name')} />
              </label>
            )}
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700">Email</span>
              <input className="input" type="email" required autoComplete="email" value={form.email} onChange={set('email')} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700">Password</span>
              <input
                className="input"
                type="password"
                required
                minLength={isRegister ? 8 : 1}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                value={form.password}
                onChange={set('password')}
              />
              {isRegister && <span className="mt-1.5 block text-xs text-slate-400">At least 8 characters.</span>}
            </label>
            <button className="btn-primary w-full py-3" disabled={busy}>
              {busy ? 'Please wait…' : isRegister ? 'Create account' : 'Log in'}
            </button>
          </form>
          <div className="mt-6 border-t border-slate-100 pt-5 text-center">
            <GuestButton className="btn-secondary w-full" label="Continue as guest" />
          </div>
        </div>
        <p className="mt-6 text-center text-sm text-slate-500">
          {isRegister ? 'Already have an account? ' : 'New here? '}
          <Link href={isRegister ? '/login' : '/register'} className="font-semibold text-brand-700 hover:underline">
            {isRegister ? 'Log in' : 'Create an account'}
          </Link>
        </p>
      </div>
    </div>
  );
}
