import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(req: NextRequest) {
  const token = req.cookies.get('admin_token')?.value;
  const { pathname } = req.nextUrl;

  // Never block "/" or "/auth/*"
  if (pathname === '/' || pathname.startsWith('/auth')) {
    return NextResponse.next();
  }

  if (pathname.startsWith('/admin') && !token) {
    return NextResponse.redirect(new URL('/auth/login', req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*'],
};