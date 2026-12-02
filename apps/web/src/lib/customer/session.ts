import 'server-only';
import type { CustomerProfile } from '@barbershop/shared';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ApiError } from '@/lib/api';
import { SERVER_API_URL } from '@/lib/config';
import { CUSTOMER_COOKIE, WHO_COOKIE } from '@/lib/session-cookies';
import { clientHeaders } from '@/lib/internal-headers';

const secure = process.env.NODE_ENV === 'production';

export async function setCustomerToken(token: string, maxAgeSec: number) {
  const jar = await cookies();
  jar.set(CUSTOMER_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeSec,
  });
  jar.set(WHO_COOKIE, 'customer', {
    httpOnly: false,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeSec,
  });
}

export async function getCustomerToken() {
  return (await cookies()).get(CUSTOMER_COOKIE)?.value ?? null;
}

/** Запит до API від імені клієнта. Без сесії або з простроченою веде на вхід. */
export async function customerApi<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getCustomerToken();
  if (!token) redirect('/login');
  const res = await fetch(`${SERVER_API_URL}${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(await clientHeaders()),
      ...init?.headers,
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 401 || res.status === 403) redirect('/login?expired=1');
  const body = res.status === 204 ? undefined : await res.json().catch(() => undefined);
  if (!res.ok) {
    const raw = (body as { message?: string | string[] } | undefined)?.message;
    throw new ApiError(
      res.status,
      Array.isArray(raw) ? raw.join('; ') : (raw ?? res.statusText),
      body,
    );
  }
  return body as T;
}

export type CustomerState =
  | { status: 'guest' }
  | { status: 'signed-in'; customer: CustomerProfile }
  /** Сесія є, але API не відповіло: це не привід відправляти людину на вхід */
  | { status: 'unavailable' };

/** Хто відкрив сторінку: гість (немає або прострочена сесія), клієнт, або API недоступне. */
export async function getCustomerState(): Promise<CustomerState> {
  const token = await getCustomerToken();
  if (!token) return { status: 'guest' };
  const res = await fetch(`${SERVER_API_URL}/me`, {
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, ...(await clientHeaders()) },
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!res || res.status >= 500) return { status: 'unavailable' };
  if (!res.ok) return { status: 'guest' };
  return { status: 'signed-in', customer: (await res.json()) as CustomerProfile };
}
