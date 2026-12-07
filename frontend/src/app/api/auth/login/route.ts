import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;

  if (!apiUrl) {
    return NextResponse.json(
      { message: 'Authentication service is not configured.' },
      { status: 500 },
    );
  }

  let requestBody: string;

  try {
    requestBody = await request.text();
    JSON.parse(requestBody);
  } catch {
    return NextResponse.json({ message: 'Invalid login request.' }, { status: 400 });
  }

  let upstream: Response;

  try {
    upstream = await fetch(`${apiUrl.replace(/\/+$/, '')}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: requestBody,
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json(
      { message: 'Authentication service is unavailable.' },
      { status: 502 },
    );
  }

  const responseBody = await upstream.text();

  const response = new NextResponse(responseBody, {
    status: upstream.status,
    headers: {
      'Content-Type': upstream.headers.get('content-type') ?? 'application/json',
      'Cache-Control': 'no-store',
    },
  });

  if (upstream.ok) {
    const setCookie = upstream.headers.get('set-cookie');

    if (!setCookie) {
      return NextResponse.json(
        { message: 'Authentication service did not issue a session cookie.' },
        { status: 502 },
      );
    }

    response.headers.set('Set-Cookie', setCookie);
  }

  return response;
}
