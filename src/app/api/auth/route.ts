import { NextRequest, NextResponse } from 'next/server';
import {
  AuthConfigError,
  attachSessionCookie,
  createSessionToken,
  isRequestAuthenticated,
  verifyPasscode,
} from '@/lib/auth';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

export async function GET(request: NextRequest) {
  return NextResponse.json(
    { authenticated: isRequestAuthenticated(request) },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const passcode =
    body !== null &&
    typeof body === 'object' &&
    'passcode' in body &&
    typeof (body as { passcode: unknown }).passcode === 'string'
      ? (body as { passcode: string }).passcode
      : '';

  if (!passcode) {
    return NextResponse.json(
      { error: 'Passcode is required.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    if (!verifyPasscode(passcode)) {
      return NextResponse.json(
        { error: 'Invalid passcode.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const token = createSessionToken();
    const response = NextResponse.json(
      { authenticated: true },
      { status: 200, headers: NO_STORE_HEADERS }
    );
    return attachSessionCookie(response, token);
  } catch (err) {
    if (err instanceof AuthConfigError) {
      return NextResponse.json(
        { error: 'Server authentication is not configured.' },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }
    return NextResponse.json(
      { error: 'Authentication failed.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
