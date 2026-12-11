import { NextResponse, NextRequest } from 'next/server';
import Jwt from 'jsonwebtoken';

export function proxy(request: NextRequest) {
  console.log('Proxy executed:', request.nextUrl.pathname);

  const token = request.cookies.get('token')?.value;

  if (!token) {
    return NextResponse.redirect(new URL('/auth/login', request.url));
  }

  try {
    const secret = process.env.JWTKEY;

    if (!secret) {
      throw new Error('JWTKEY is missing');
    }

    Jwt.verify(token, secret);

    return NextResponse.next();
  } catch (error) {
    console.log('JWT verification failed:', error);

    const response = NextResponse.redirect(new URL('/auth/login', request.url));

    response.cookies.delete('token');

    return response;
  }
}

export const config = {
  matcher: ['/', '/dashboard/:path*'],
};
