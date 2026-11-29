import { Injectable, type ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { timingSafeEqual } from 'node:crypto';

// Сайт (Next) ходить в API зі свого сервера: вхід, коди з SMS, адмінка, кабінет.
// Без цього всі користувачі мали б одну IP (сервера сайту) і ділили б один ліміт:
// п'ять чужих невдалих входів блокували б вхід усім. Тому сайт передає справжню IP
// клієнта в X-Client-IP і підписує запит спільним секретом INTERNAL_API_SECRET.
// Без правильного секрету заголовок ігнорується, щоб його не можна було підробити.

export const INTERNAL_SECRET_HEADER = 'x-internal-secret';
export const CLIENT_IP_HEADER = 'x-client-ip';

function isInternal(req: Record<string, any>): boolean {
  const expected = process.env.INTERNAL_API_SECRET;
  const given = req.headers?.[INTERNAL_SECRET_HEADER];
  if (!expected || typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function forwardedIp(req: Record<string, any>): string | null {
  const ip = req.headers?.[CLIENT_IP_HEADER];
  return typeof ip === 'string' && ip.length > 0 && ip.length <= 64 ? ip : null;
}

@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(
    req: Record<string, any>,
  ): Promise<string> {
    const ip = isInternal(req) ? forwardedIp(req) : null;
    return ip ?? (req.ip as string);
  }

  // Службові запити сайту без клієнта (кешовані прайс, майстри, відгуки) не лімітуємо
  protected override async shouldSkip(
    context: ExecutionContext,
  ): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Record<string, any>>();
    return isInternal(req) && !forwardedIp(req);
  }
}
