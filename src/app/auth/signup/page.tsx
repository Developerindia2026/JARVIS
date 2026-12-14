'use client';

import Link from 'next/link';
import AuthShell from '@/components/auth/AuthShell';
import React, { useState } from 'react';
import axios from 'axios';

const inputClass =
  'w-full rounded-xl border border-transparent bg-slate-100 px-4 py-3 text-sm text-slate-900 outline-none transition duration-300 placeholder:text-slate-400 hover:bg-slate-200/70 focus:border-emerald-600 focus:bg-white focus:shadow-[0_0_0_4px_rgba(5,150,105,0.12)]';

const labelClass = 'mb-1.5 block text-sm font-semibold text-slate-800';

/** Signup page ( /auth/signup ) */
export default function SignupPage() {
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  /** Keeps formData in sync with whatever the user types (uses each input's `name`). */
  const handleInput = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  /** Sends the form to /api/auth/signup. On success the API sets the token cookie → go to the dashboard. */
  const handleSubmit = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault(); // stop the page from reloading
    setError('');
    setLoading(true);

    try {
      await axios.post('/api/auth/signup', formData);
      // Full navigation (not router.push): the client router may have cached the
      // earlier "/ → /auth/login" redirect from when there was no token cookie.
      // A real page load sends the new cookie to the proxy and opens the dashboard.
      window.location.replace('/');
      // loading stays true while the browser moves to the dashboard
    } catch (err) {
      console.error('[signup] failed:', err);

      // Show the API's own message (e.g. "email is already registered") when there is one
      const message = axios.isAxiosError<{ message?: string }>(err)
        ? err.response?.data?.message
        : undefined;
      setError(message ?? 'Something went wrong. Please try again.');
      setLoading(false);
    }
  };

  return (
    <AuthShell
      panelTitle="MEET YOUR AI ASSISTANT."
      panelSubtitle="Create an account and start talking to Jarvis in seconds."
      heading="Create your Jarvis account"
    >
      <form className="space-y-5" onSubmit={handleSubmit}>
        <div>
          <label htmlFor="username" className={labelClass}>
            Username
          </label>
          <input
            id="username"
            name="username"
            type="text"
            placeholder="Choose a username"
            autoComplete="username"
            value={formData.username}
            onChange={handleInput}
            required
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="email" className={labelClass}>
            Email address
          </label>
          <input
            id="email"
            name="email"
            type="email"
            placeholder="you@example.com"
            autoComplete="email"
            value={formData.email}
            onChange={handleInput}
            required
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="password" className={labelClass}>
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            placeholder="Min. 8 characters"
            autoComplete="new-password"
            minLength={8}
            value={formData.password}
            onChange={handleInput}
            required
            className={inputClass}
          />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="pt-2">
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-[#073d2e] px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-emerald-900/25 transition duration-300 hover:bg-[#0a5240] disabled:opacity-60"
          >
            {loading ? 'Creating account...' : 'Create account'}
          </button>
        </div>
      </form>

      <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-400">
        By signing up, you agree to our{' '}
        <Link href="/terms" className="underline underline-offset-2 hover:text-emerald-700">
          Terms
        </Link>{' '}
        and{' '}
        <Link href="/privacy" className="underline underline-offset-2 hover:text-emerald-700">
          Privacy Policy
        </Link>
        .
      </p>

      <p className="mt-4 text-center text-xs text-slate-500">
        Already have a Jarvis account?{' '}
        <Link
          href="/auth/login"
          className="font-semibold text-slate-900 underline underline-offset-2 transition-colors hover:text-emerald-700"
        >
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
