import { NextResponse, NextRequest } from 'next/server';
import Jwt from 'jsonwebtoken';

export function proxy(request: NextRequest) {
  const token = request.cookies.get('token')?.value;

  // Check if token exists
  if (!token) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  try {
    const secret = process.env.JWTKEY;

    if (!secret) {
      throw new Error('JWT key is missing');
    }

    // Verify JWT token
    Jwt.verify(token, secret);

    return NextResponse.next();
  } catch (error) {
    // Invalid or expired token
    const response = NextResponse.redirect(new URL('/login', request.url));

    response.cookies.delete('token');

    return response;
  }
}

// Define protected routes
export const config = {
  matcher: ['/dashboard/:path*', '/profile/:path*'],
};
