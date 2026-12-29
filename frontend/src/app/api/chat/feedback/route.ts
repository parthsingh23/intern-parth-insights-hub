import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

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

  let bodyText: string;
  try {
    bodyText = await request.text();
    const parsed: unknown = JSON.parse(bodyText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json(
        { message: 'Invalid feedback payload.' },
        { status: 400 },
      );
    }
  } catch {
    return NextResponse.json({ message: 'Invalid feedback payload.' }, { status: 400 });
  }

  try {
    const upstream = await fetch(`${apiUrl.replace(/\/+$/, '')}/chat/feedback`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `access_token=${accessToken}`,
      },
      body: bodyText,
      cache: 'no-store',
      signal: request.signal,
    });

    const responseText = await upstream.text();
    return new NextResponse(responseText, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') ?? 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    if (request.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
      return new NextResponse(null, { status: 499 });
    }
    return NextResponse.json(
      { message: 'Unable to submit feedback.' },
      { status: 502 },
    );
  }
}
