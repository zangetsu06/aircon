import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  getMelviewClient,
  InvalidCommandError,
  MelviewUnavailableError,
  type UnitCommandInput,
} from '@/lib/melview';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authError = requireAuth(request);
  if (authError) {
    authError.headers.set('Cache-Control', 'no-store');
    return authError;
  }

  const { id } = await context.params;
  if (!id || !id.trim()) {
    return NextResponse.json(
      { confirmed: false, error: 'Unit ID is required.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { confirmed: false, error: 'Invalid JSON body.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json(
      { confirmed: false, error: 'Command payload must be a JSON object.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const raw = body as Record<string, unknown>;
  const commandInput: UnitCommandInput = {
    power: raw.power as UnitCommandInput['power'],
    setpoint: raw.setpoint as UnitCommandInput['setpoint'],
    mode: raw.mode as UnitCommandInput['mode'],
    fan: raw.fan as UnitCommandInput['fan'],
    vaneVertical: raw.vaneVertical as UnitCommandInput['vaneVertical'],
    vaneHorizontal: raw.vaneHorizontal as UnitCommandInput['vaneHorizontal'],
  };

  try {
    const result = await getMelviewClient().sendCommandAndConfirm(
      id,
      commandInput
    );

    if (result.confirmed) {
      return NextResponse.json(
        {
          confirmed: true,
          unit: result.unit,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        confirmed: false,
        timedOut: true,
        error: 'Command confirmation timed out after 5 seconds.',
        lastConfirmedUnit: result.unit,
      },
      { status: 504, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof InvalidCommandError) {
      return NextResponse.json(
        { confirmed: false, error: err.message },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (err instanceof MelviewUnavailableError) {
      return NextResponse.json(
        {
          confirmed: false,
          error: err.message,
          connectionState: 'melview_unavailable',
        },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        confirmed: false,
        error: 'Unable to send command to the AC service.',
        connectionState: 'melview_unavailable',
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}
