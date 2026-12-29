import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

const MAX_CHAT_REQUEST_BYTES = 64 * 1024;

export async function POST(request: Request) {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;

  if (!apiUrl) {
    return NextResponse.json(
      { message: 'Chat service is not configured.' },
      { status: 500 },
    );
  }

  const cookieStore = await cookies();
  const accessToken = cookieStore.get('access_token')?.value;

  if (!accessToken) {
    return NextResponse.json({ message: 'Authentication required.' }, { status: 401 });
  }

  let requestBody: string;
  try {
    requestBody = await request.text();
    if (requestBody.length > MAX_CHAT_REQUEST_BYTES) {
      return NextResponse.json(
        { message: 'Chat request is too large.' },
        { status: 413 },
      );
    }
    const parsed: unknown = JSON.parse(requestBody);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ message: 'Invalid chat request.' }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ message: 'Invalid chat request.' }, { status: 400 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${apiUrl.replace(/\/+$/, '')}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `access_token=${accessToken}`,
      },
      body: requestBody,
      cache: 'no-store',
      signal: request.signal,
    });
  } catch (err) {
    if (request.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
      return new NextResponse(null, { status: 499 });
    }
    return NextResponse.json(
      { message: 'Chat service is unavailable.' },
      { status: 502 },
    );
  }

  if (!upstream.ok || !upstream.body) {
    const bodyText = await upstream.text();
    return new NextResponse(bodyText, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') ?? 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  }

  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
