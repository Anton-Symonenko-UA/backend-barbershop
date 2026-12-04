'use server';

import {
  customerCodeRequestSchema,
  customerCodeVerifySchema,
  customerProfileSchema,
  type CustomerCodeSent,
  type CustomerSession,
} from '@barbershop/shared';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { SERVER_API_URL } from '@/lib/config';
import { customerApi, setCustomerToken } from './session';
import { clientHeaders } from '@/lib/internal-headers';

export type CodeState =
  | { ok: true; phone: string; retryAfterSec: number; devCode?: string }
  | { ok: false; message: string }
  | null;

async function post<T>(path: string, body: unknown) {
  const res = await fetch(`${SERVER_API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await clientHeaders()) },
    body: JSON.stringify(body),
    cache: 'no-store',
  }).catch(() => null);
  if (!res) return { ok: false as const, message: 'Сервер недоступний. Спробуйте за хвилину.' };
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const raw = (data as { message?: string | string[] }).message;
    // Збої сервера не показуємо сирими («Internal server error»)
    if (res.status >= 500 && res.status !== 503) {
      return {
        ok: false as const,
        status: res.status,
        message: 'Сервер тимчасово недоступний. Спробуйте за хвилину.',
      };
    }
    const message =
      res.status === 429 && !raw
        ? 'Забагато спроб. Зачекайте кілька хвилин.'
        : Array.isArray(raw)
          ? raw.join('; ')
          : (raw ?? 'Щось пішло не так. Спробуйте ще раз.');
    return { ok: false as const, status: res.status, message };
  }
  return { ok: true as const, data: data as T };
}

export async function requestCode(phone: string): Promise<CodeState> {
  const parsed = customerCodeRequestSchema.safeParse({ phone });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const res = await post<CustomerCodeSent>('/customer-auth/code', parsed.data);
  if (!res.ok) return { ok: false, message: res.message };
  return { ok: true, phone: parsed.data.phone, ...res.data };
}

export async function verifyCode(
  phone: string,
  code: string,
  next?: string,
): Promise<{ message: string } | void> {
  const parsed = customerCodeVerifySchema.safeParse({ phone, code });
  if (!parsed.success) return { message: parsed.error.issues[0].message };
  const res = await post<CustomerSession>('/customer-auth/verify', parsed.data);
  if (!res.ok) return { message: res.message };
  await setCustomerToken(res.data.accessToken, res.data.expiresIn);
  // Лише внутрішні шляхи: без open redirect
  redirect(
    next && /^\/(account|booking|reviews)([/?][\w/?=&%-]*)?$/.test(next) ? next : '/account',
  );
}

export async function updateName(
  _: unknown,
  fd: FormData,
): Promise<{ ok: boolean; message: string } | null> {
  const parsed = customerProfileSchema.safeParse({ name: fd.get('name') });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  await customerApi('/me', { method: 'PATCH', body: JSON.stringify(parsed.data) });
  refresh();
  return { ok: true, message: 'Збережено' };
}
