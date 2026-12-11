import { NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import { cookies } from 'next/headers';
import { isValidObjectId } from 'mongoose';
import ConnectDB from '@/lib/database';
import User from '@/models/users';

type TokenPayload = {
  email: string;
  id: string; // MongoDB ObjectId as a string
  name: string;
};

export async function GET() {
  // Keep cookies() outside try/catch: during the build Next.js rejects it on purpose to
  // mark this route as dynamic, and catching that rejection logs a false error.
  const cookieStore = await cookies();
  const token = cookieStore.get('token')?.value;

  try {
    if (!token) {
      return NextResponse.json(
        { message: 'Token not found. Please login first.' },
        { status: 401 }
      );
    }

    const secret = process.env.JWTKEY;
    if (!secret) {
      throw new Error('JWTKEY is not configured');
    }

    // Payload shape comes from /api/auth/login and /api/auth/signup: { email, id, name }
    let payload: TokenPayload;
    try {
      payload = jwt.verify(token, secret) as TokenPayload;
    } catch {
      return NextResponse.json({ message: 'Invalid or expired token' }, { status: 401 });
    }

    // Old tokens from the PostgreSQL days carry a numeric id – treat them as invalid
    if (!isValidObjectId(payload.id)) {
      return NextResponse.json({ message: 'Invalid token, please login again' }, { status: 401 });
    }

    await ConnectDB();

    // Read the current username from MongoDB (also confirms the user still exists)
    const user = await User.findById(payload.id).select('username').lean();

    if (!user) {
      return NextResponse.json({ message: 'User not found' }, { status: 404 });
    }

    return NextResponse.json({ message: 'username recieved', data: user.username }, { status: 200 });
  } catch (error) {
    console.error('[greet] failed:', error);
    return NextResponse.json({ message: 'internal server error' }, { status: 500 });
  }
}
