import { NextResponse, type NextRequest } from "next/server";
import Jwt from "jsonwebtoken";

const LOGIN_PATH = "/auth/login";
const HOME_PATH = "/";

/** True when the request carries a valid, unexpired JWT in the "token" cookie. */
function hasValidSession(request: NextRequest): boolean {
  const token = request.cookies.get("token")?.value;
  const secret = process.env.JWTKEY;
  if (!token || !secret) return false;

  try {
    Jwt.verify(token, secret);
    return true;
  } catch {
    return false;
  }
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isAuthPage = pathname.startsWith("/auth");
  const loggedIn = hasValidSession(request);

  // Signed-in users never need the login/signup pages: send them to the dashboard.
  if (isAuthPage) {
    return loggedIn
      ? NextResponse.redirect(new URL(HOME_PATH, request.url))
      : NextResponse.next();
  }

  // Protected pages ( / and /dashboard/* )
  if (loggedIn) return NextResponse.next();

  const response = NextResponse.redirect(new URL(LOGIN_PATH, request.url));
  // Drop a stale/invalid token so the login page starts clean
  if (request.cookies.has("token")) response.cookies.delete("token");
  return response;
}

export const config = {
  matcher: ["/", "/dashboard/:path*", "/auth/:path*"],
};
