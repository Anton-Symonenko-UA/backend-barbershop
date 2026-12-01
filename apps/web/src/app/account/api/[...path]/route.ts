import { cookies } from 'next/headers';
import { SERVER_API_URL } from '@/lib/config';
import { CUSTOMER_COOKIE } from '@/lib/session-cookies';
import { clientHeaders } from '@/lib/internal-headers';

// Проксі для дій у кабінеті клієнта: браузер не бачить токен (він у httpOnly-cookie),
// тож запити йдуть через сайт, а сюди пропускаємо лише маршрути записів клієнта.
const ALLOWED = /^bookings(\/[\w-]{1,64}\/(availability|cancel|reschedule))?$/;

async function forward(req: Request, path: string[]) {
  const joined = path.join('/');
  if (!ALLOWED.test(joined)) return Response.json({ message: 'Not found' }, { status: 404 });
  const token = (await cookies()).get(CUSTOMER_COOKIE)?.value;
  if (!token) return Response.json({ message: 'Увійдіть знову' }, { status: 401 });
  const search = new URL(req.url).search;
  const res = await fetch(`${SERVER_API_URL}/me/${joined}${search}`, {
    method: req.method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(await clientHeaders()),
    },
    body: req.method === 'POST' ? await req.text() : undefined,
    cache: 'no-store',
  });
  return new Response(res.body, {
    status: res.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export async function GET(req: Request, ctx: RouteContext<'/account/api/[...path]'>) {
  return forward(req, (await ctx.params).path);
}

export async function POST(req: Request, ctx: RouteContext<'/account/api/[...path]'>) {
  return forward(req, (await ctx.params).path);
}
