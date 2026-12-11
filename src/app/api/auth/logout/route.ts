import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export async function POST() {
  // Keep cookies() outside try/catch so Next.js's own request-time signals are not swallowed
  const cookieStore = await cookies();

  try {
    cookieStore.delete('token');

    return NextResponse.json({ message: 'token revoked' }, { status: 200 });
  } catch (error) {
    console.error('[logout] failed:', error);
    return NextResponse.json({ message: 'internal server error' }, { status: 500 });
  }
}
