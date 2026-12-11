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
 * 2. Rejects an email that is already registered (409)
 * 3. Saves the user with a hashed password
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

    await ConnectDB();

    /* ── 2. Email already registered? ── */
    const existing = await User.exists({ email });

    if (existing) {
      return NextResponse.json({ message: 'Email is already registered' }, { status: 409 });
    }

    /* ── 3. Save the user ── */
    const hashedPassword = await bcrypt.hash(password, 10);

    let user;
    try {
      user = await User.create({ username, email, password: hashedPassword });
    } catch (err) {
      // Unique index on email: two signups racing with the same email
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
