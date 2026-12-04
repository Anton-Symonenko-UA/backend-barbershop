'use server';

import { reviewCreateSchema, type ReviewCreateInput } from '@barbershop/shared';
import { refresh, updateTag } from 'next/cache';
import { SERVER_API_URL } from '@/lib/config';
import { getCustomerToken } from '@/lib/customer/session';
import { clientHeaders } from '@/lib/internal-headers';

export type ReviewResult =
  | { ok: true }
  | { ok: false; message: string; /** сесія скінчилась: треба увійти знову */ signIn?: boolean };

/**
 * Надсилає відгук від імені клієнта, що увійшов, і одразу скидає кеш відгуків: новий видно на сайті відразу,
 * а не через кілька хвилин, як було б при запиті з браузера напряму в API.
 */
export async function submitReview(input: ReviewCreateInput): Promise<ReviewResult> {
  const parsed = reviewCreateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  // Відгук лише від клієнта, що увійшов: токен з httpOnly-cookie
  const token = await getCustomerToken();
  if (!token) return { ok: false, signIn: true, message: 'Увійдіть, щоб залишити відгук' };
  const res = await fetch(`${SERVER_API_URL}/me/reviews`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(await clientHeaders()),
    },
    body: JSON.stringify(parsed.data),
    cache: 'no-store',
  }).catch(() => null);
  if (!res) return { ok: false, message: 'Сервер недоступний. Спробуйте за хвилину.' };
  if (res.status === 401 || res.status === 403) {
    return { ok: false, signIn: true, message: 'Сесія завершилась. Увійдіть знову.' };
  }
  if (res.status === 429) {
    return { ok: false, message: 'Забагато відгуків з цієї мережі. Спробуйте пізніше.' };
  }
  if (!res.ok) return { ok: false, message: 'Не вдалося надіслати відгук. Спробуйте ще раз.' };
  updateTag('reviews');
  refresh();
  return { ok: true };
}
