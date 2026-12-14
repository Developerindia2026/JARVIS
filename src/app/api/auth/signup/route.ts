import { NextResponse } from 'next/server';
import ConnectDB from '@/lib/database';
import User from '@/models/users';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

/**
 * POST /api/auth/signup
 * Body: { username, email, password }
 *
 * 1. Validates the body
 * 2. Hashes the password (in parallel with the DB connection)
 * 3. Saves the user; a duplicate email is rejected by the unique index (409)
 * 4. Signs a JWT – same payload shape as /api/auth/login: { email, id, name }
 * 5. Stores the JWT in an httpOnly "token" cookie
 */
export async function POST(request: Request) {
  try {
    /* ── 1. Validate the body ── */
    const body = await request.json().catch(() => null);
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username || !email || !password) {
      return NextResponse.json({ message: 'All fields are required' }, { status: 400 });
    }

    if (password.length < 8) {
      return NextResponse.json(
        { message: 'Password must be at least 8 characters' },
        { status: 400 }
      );
    }

    // Check the secret before touching the database, so no user is created if it is missing
    const secret = process.env.JWTKEY;
    if (!secret) {
      throw new Error('JWTKEY is not configured');
    }

    /* ── 2 + 3. Hash the password while the DB connects, then save ──
       No separate "email exists?" query: the unique index on email rejects a
       duplicate with error 11000, which saves a full database round trip. */
    const [hashedPassword] = await Promise.all([bcrypt.hash(password, 10), ConnectDB()]);

    let user;
    try {
      user = await User.create({ username, email, password: hashedPassword });
    } catch (err) {
      // Unique index on email: the email is already registered
      if ((err as { code?: number })?.code === 11000) {
        return NextResponse.json({ message: 'Email is already registered' }, { status: 409 });
      }
      throw err;
    }

    /* ── 4. Sign the JWT (same fields as login, so /api/greet can read `name`) ── */
    const token = jwt.sign({ email: user.email, id: user._id.toString(), name: user.username }, secret, {
      expiresIn: '7d',
    });

    /* ── 5. Set the cookie and respond ── */
    const response = NextResponse.json(
      { message: 'Account created successfully' },
      { status: 201 }
    );

    response.cookies.set('token', token, {
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 24 * 7, // 7 days – same as the JWT
    });

    return response;
  } catch (error) {
    console.error('[signup] failed:', error);
    return NextResponse.json(
      { message: 'Internal server error, please try again' },
      { status: 500 }
    );
  }
}
