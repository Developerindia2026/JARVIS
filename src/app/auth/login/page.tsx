'use client';

import Link from 'next/link';
import AuthShell from '@/components/auth/AuthShell';
import React, { useState } from 'react';
import axios from 'axios';

const inputClass =
  'w-full rounded-xl border border-transparent bg-slate-100 px-4 py-3 text-sm text-slate-900 outline-none transition duration-300 placeholder:text-slate-400 hover:bg-slate-200/70 focus:border-emerald-600 focus:bg-white focus:shadow-[0_0_0_4px_rgba(5,150,105,0.12)]';

const labelClass = 'mb-1.5 block text-sm font-semibold text-slate-800';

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
      const response = await axios.post('/api/auth/login', formData);

      // Force a full navigation so the newly-set auth cookie is read
      // by the server/middleware on the destination page.
      if (response.status >= 200 && response.status < 300) {
        window.location.replace('/');
        return; // loading stays true while the browser moves to the dashboard
      }
      setLoading(false);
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
              className="text-xs font-semibold text-slate-800 underline underline-offset-2 transition-colors hover:text-emerald-700"
            >
              Forgot password?
            </Link>
          </div>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="pt-2">
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-[#073d2e] px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-emerald-900/25 transition duration-300 hover:bg-[#0a5240] disabled:opacity-60"
          >
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </div>
      </form>

      <p className="mt-6 text-center text-xs text-slate-500">
        Don&rsquo;t have a Jarvis account?{' '}
        <Link
          href="/auth/signup"
          className="font-semibold text-slate-900 underline underline-offset-2 transition-colors hover:text-emerald-700"
        >
          Create your account
        </Link>
      </p>
    </AuthShell>
  );
}
