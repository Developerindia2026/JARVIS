import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import Jwt from 'jsonwebtoken';
import ConnectDB from '@/lib/database';
import User from '@/models/users';

/**
 * POST /api/auth/login
 * Body: { email, password }
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!email || !password) {
      return NextResponse.json({ message: 'Email and password are required' }, { status: 400 });
    }

    const secret = process.env.JWTKEY;
    if (!secret) {
      throw new Error('JWTKEY is not configured');
    }

    await ConnectDB();

    // password has no `select: false`, so it is returned; .lean() gives a plain object
    const user = await User.findOne({ email }).select('username email password').lean();

    if (!user) {
      return NextResponse.json({ message: 'email not found' }, { status: 401 });
    }

    const compareHash = await bcrypt.compare(password, user.password);

    if (!compareHash) {
      return NextResponse.json({ message: 'password not matched' }, { status: 401 });
    }

    const token = Jwt.sign(
      {
        email: user.email,
        id: user._id.toString(),
        name: user.username,
      },
      secret,
      { expiresIn: '7d' }
    );

    const response = NextResponse.json({ message: 'login successfully done' }, { status: 200 });

    response.cookies.set('token', token, {
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 24 * 7, // 7 days – same as the JWT
    });

    return response;
  } catch (error) {
    console.error('[login] failed:', error);
    return NextResponse.json({ message: 'internal server error' }, { status: 500 });
  }
}
