import 'server-only';

import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

export const SESSION_COOKIE_NAME = 'ac_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

interface SessionPayload {
  iat: number;
  exp: number;
}

export class AuthConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthConfigError';
  }
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getAuthSecrets(): { passcode: string; secret: string } {
  const passcode = process.env.APP_PASSCODE ?? '';
  const secret = process.env.SESSION_SECRET ?? '';

  if (!passcode || !secret) {
    throw new AuthConfigError(
      'Server authentication environment variables are not configured.'
    );
  }

  return { passcode, secret };
}

function signPayload(payloadBase64Url: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(payloadBase64Url)
    .digest('base64url');
}

export function verifyPasscode(candidate: string): boolean {
  const { passcode } = getAuthSecrets();
  return timingSafeStringEqual(candidate, passcode);
}

export function createSessionToken(nowMs: number = Date.now()): string {
  const { secret } = getAuthSecrets();
  const payload: SessionPayload = {
    iat: nowMs,
    exp: nowMs + SESSION_TTL_SECONDS * 1000,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const signature = signPayload(encodedPayload, secret);
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  nowMs: number = Date.now()
): boolean {
  if (!token) {
    return false;
  }

  const secret = process.env.SESSION_SECRET ?? '';
  if (!secret) {
    return false;
  }

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return false;
  }

  const [encodedPayload, providedSignature] = parts;
  const expectedSignature = signPayload(encodedPayload, secret);

  if (!timingSafeStringEqual(providedSignature, expectedSignature)) {
    return false;
  }

  try {
    const decoded = Buffer.from(encodedPayload, 'base64url').toString('utf8');
    const payload = JSON.parse(decoded) as Partial<SessionPayload>;

    if (
      typeof payload.iat !== 'number' ||
      typeof payload.exp !== 'number' ||
      !Number.isFinite(payload.iat) ||
      !Number.isFinite(payload.exp)
    ) {
      return false;
    }

    if (payload.exp <= nowMs) {
      return false;
    }

    // Allow minor clock skew (60s) for issued-at timestamp.
    if (payload.iat > nowMs + 60_000) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export function attachSessionCookie(
  response: NextResponse,
  token: string
): NextResponse {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
  return response;
}

export function isRequestAuthenticated(
  request: NextRequest,
  nowMs: number = Date.now()
): boolean {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token, nowMs);
}

export function requireAuth(
  request: NextRequest,
  nowMs: number = Date.now()
): NextResponse | null {
  if (!isRequestAuthenticated(request, nowMs)) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401 }
    );
  }
  return null;
}
