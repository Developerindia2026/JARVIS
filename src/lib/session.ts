import { cookies } from 'next/headers';
import jwt from 'jsonwebtoken';

export type Session = { id: string; email?: string };

/** The signed-in user, or null when the cookie is missing, invalid or expired. */
export async function getSession(): Promise<Session | null> {
  // Outside try/catch, so Next.js's own request-time signals are not swallowed
  const token = (await cookies()).get('token')?.value;
  const secret = process.env.JWTKEY;
  if (!token || !secret) return null;
  try {
    const payload = jwt.verify(token, secret);
    if (typeof payload === 'string' || typeof payload.id !== 'string' || !payload.id) return null;
    return { id: payload.id, email: typeof payload.email === 'string' ? payload.email : undefined };
  } catch {
    return null;
  }
}
