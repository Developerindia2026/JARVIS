'use client';

import Link from 'next/link';
import AuthShell from '@/components/auth/AuthShell';
import React, { useState } from 'react';
import { postJson } from '@/lib/http';

const inputClass =
  'w-full rounded-xl border border-transparent bg-white/5 px-4 py-3 text-sm text-stone-50 outline-none transition duration-300 placeholder:text-stone-400 hover:bg-white/5 focus:border-brand focus:bg-[#131416] focus:shadow-[0_0_0_4px_rgba(214,51,10,0.2)]';

const labelClass = 'mb-1.5 block text-sm font-semibold text-stone-50';

/** Login page ( /auth/login ) */
export default function LoginPage() {
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleInput = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); // page reload rokta hai
    setError('');
    setLoading(true);
    try {
      await postJson('/api/auth/login', formData);

      // Force a full navigation so the newly-set auth cookie is read
      // by the server/middleware on the destination page.
      window.location.replace('/');
      // loading stays true while the browser moves to the dashboard
    } catch (err) {
      console.error(err);
      setError('Login failed. Please check your details and try again.');
      setLoading(false);
    }
  };

  return (
    <AuthShell
      panelTitle="WELCOME BACK."
      panelSubtitle="Pick up right where you left off with Jarvis."
      heading="Welcome back to Jarvis"
    >
      <form className="space-y-5" onSubmit={handleSubmit}>
        <div>
          <label htmlFor="email" className={labelClass}>
            Email or username
          </label>
          <input
            id="email"
            name="email"
            type="text"
            placeholder="you@example.com"
            autoComplete="username"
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
            placeholder="Enter your password"
            autoComplete="current-password"
            value={formData.password}
            onChange={handleInput}
            required
            className={inputClass}
          />
          <div className="mt-2">
            <Link
              href="/auth/forgot-password"
              className="text-xs font-semibold text-stone-50 underline underline-offset-2 transition-colors hover:text-orange-400"
            >
              Forgot password?
            </Link>
          </div>
        </div>

        {error && <p className="text-sm text-red-300">{error}</p>}

        <div className="pt-2">
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-brand px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-black/40 transition duration-300 hover:bg-brand-hi disabled:opacity-60"
          >
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </div>
      </form>

      <p className="mt-6 text-center text-xs text-stone-400">
        Don&rsquo;t have a Jarvis account?{' '}
        <Link
          href="/auth/signup"
          className="font-semibold text-stone-50 underline underline-offset-2 transition-colors hover:text-orange-400"
        >
          Create your account
        </Link>
      </p>
    </AuthShell>
  );
}
