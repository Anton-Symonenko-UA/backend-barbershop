import 'server-only';
import { headers } from 'next/headers';

// Заголовки для запитів сайту в API з сервера. Секрет підтверджує, що запит від сайту,
// а X-Client-IP передає справжню IP відвідувача: тоді ліміти API рахуються для кожного
// окремо, а не для всіх разом з IP сервера сайту. Див. AppThrottlerGuard в API.

const SECRET = process.env.INTERNAL_API_SECRET;

/** Для службових запитів без відвідувача (кешовані прайс, майстри, відгуки). */
export function serviceHeaders(): Record<string, string> {
  return SECRET ? { 'X-Internal-Secret': SECRET } : {};
}

/** Для запитів від імені відвідувача: вхід, коди, адмінка, кабінет. */
export async function clientHeaders(): Promise<Record<string, string>> {
  if (!SECRET) return {};
  return { 'X-Internal-Secret': SECRET, 'X-Client-IP': await clientIp() };
}

async function clientIp(): Promise<string> {
  const h = await headers();
  const real = h.get('x-real-ip')?.trim();
  if (real) return real;
  // Останню адресу дописує найближчий до нас проксі: її клієнт підробити не може
  const forwarded = h
    .get('x-forwarded-for')
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return forwarded?.at(-1) ?? 'unknown';
}
