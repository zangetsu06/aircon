import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getMelviewClient, MelviewUnavailableError } from '@/lib/melview';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

export async function GET(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) {
    authError.headers.set('Cache-Control', 'no-store');
    return authError;
  }

  const refreshParam = request.nextUrl.searchParams.get('refresh');
  const bypassCache = refreshParam === '1' || refreshParam === 'true';

  try {
    const result = await getMelviewClient().getUnits({ bypassCache });
    return NextResponse.json(result, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (err) {
    if (err instanceof MelviewUnavailableError) {
      return NextResponse.json(
        {
          error: err.message,
          connectionState: 'melview_unavailable',
        },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        error: 'Unable to communicate with the AC service.',
        connectionState: 'melview_unavailable',
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}
