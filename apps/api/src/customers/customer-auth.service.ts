import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtSigner } from '@nestjs/authentication';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import {
  normalizePhone,
  type CustomerCodeSent,
  type CustomerSession,
} from '@barbershop/shared';
import { JWT_ISSUER } from '../auth/auth.module.js';
import { CUSTOMER_SUB_PREFIX } from '../auth/user.js';
import type { Env } from '../config/env.js';
import { SmsClient } from '../notifications/sms.client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const CODE_TTL_MS = 10 * 60_000;
const RESEND_AFTER_SEC = 60;
const MAX_ATTEMPTS = 5;
// Клієнт заходить рідко, тож сесія довга: 30 днів
const SESSION_TTL_SEC = 30 * 24 * 3600;

/** Вхід клієнта без пароля: номер телефону + одноразовий код з SMS. */
@Injectable()
export class CustomerAuthService {
  private readonly logger = new Logger(CustomerAuthService.name);
  private readonly secret: string;
  private readonly isDev: boolean;
  private readonly shopName: string;
  private readonly signer: JwtSigner;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsClient,
    config: ConfigService<Env, true>,
  ) {
    this.secret = config.get('AUTH_SECRET', { infer: true });
    // Той самий ключ і issuer, що й у AuthenticationModule: JwtAuth перевіряє обидва види токенів
    this.signer = new JwtSigner({
      key: this.secret,
      issuer: JWT_ISSUER,
      ttl: `${SESSION_TTL_SEC}s`,
    });
    this.isDev = config.get('NODE_ENV', { infer: true }) === 'development';
    this.shopName = config.get('SHOP_NAME', { infer: true });
  }

  async requestCode(rawPhone: string): Promise<CustomerCodeSent> {
    const phone = normalizePhone(rawPhone);
    const existing = await this.prisma.customerLoginCode.findUnique({
      where: { phone },
    });
    if (existing) {
      const waited = (Date.now() - existing.createdAt.getTime()) / 1000;
      if (waited < RESEND_AFTER_SEC) {
        throw new HttpException(
          `Новий код можна отримати через ${Math.ceil(RESEND_AFTER_SEC - waited)} с`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const data = {
      codeHash: this.hash(phone, code),
      expiresAt: new Date(Date.now() + CODE_TTL_MS),
      attempts: 0,
      createdAt: new Date(),
    };
    await this.prisma.customerLoginCode.upsert({
      where: { phone },
      update: data,
      create: { phone, ...data },
    });

    if (this.sms.enabled) {
      try {
        await this.sms.send(
          phone,
          `${this.shopName}: код для входу ${code}. Нікому його не повідомляйте.`,
        );
      } catch (e) {
        // SMS не пішло: прибираємо код, інакше людина ще хвилину не зможе попросити новий
        await this.prisma.customerLoginCode.deleteMany({ where: { phone } });
        this.logger.error(`Login SMS failed: ${(e as Error).message}`);
        throw new HttpException(
          'Не вдалося надіслати SMS. Спробуйте ще раз за хвилину або зателефонуйте нам.',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      return { retryAfterSec: RESEND_AFTER_SEC };
    }
    // Без SMS-провайдера увійти можна лише в розробці: код повертаємо у відповіді
    if (this.isDev) {
      this.logger.warn(`SMS вимкнені, код входу для ${phone}: ${code}`);
      return { retryAfterSec: RESEND_AFTER_SEC, devCode: code };
    }
    throw new HttpException(
      'Вхід за SMS тимчасово недоступний. Зателефонуйте нам.',
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }

  async verify(rawPhone: string, code: string): Promise<CustomerSession> {
    const phone = normalizePhone(rawPhone);
    const row = await this.prisma.customerLoginCode.findUnique({
      where: { phone },
    });
    const invalid = new UnauthorizedException(
      'Код невірний або застарів. Попросіть новий.',
    );
    if (!row || row.expiresAt < new Date() || row.attempts >= MAX_ATTEMPTS)
      throw invalid;

    const expected = Buffer.from(row.codeHash, 'hex');
    const actual = Buffer.from(this.hash(phone, code), 'hex');
    if (!timingSafeEqual(expected, actual)) {
      // Атомарно: паралельні спроби не обійдуть ліміт
      await this.prisma.customerLoginCode.updateMany({
        where: { phone },
        data: { attempts: { increment: 1 } },
      });
      throw invalid;
    }
    // Код одноразовий: видаляємо; якщо паралельний запит уже використав його, count = 0
    const { count } = await this.prisma.customerLoginCode.deleteMany({
      where: { phone, codeHash: row.codeHash },
    });
    if (count === 0) throw invalid;

    // Клієнт міг ще не записуватись: створюємо картку, ім’я заповнить при першому записі
    const customer = await this.prisma.customer.upsert({
      where: { phone },
      update: {},
      create: { phone, name: '' },
      select: { id: true, name: true, phone: true },
    });
    return this.sessionFor(customer);
  }

  /** Сесія клієнта (токен на 30 днів). Окремо від verify(), щоб тести могли увійти без SMS. */
  sessionFor(customer: {
    id: string;
    name: string;
    phone: string;
  }): CustomerSession {
    const accessToken = this.signer.sign({
      sub: `${CUSTOMER_SUB_PREFIX}${customer.id}`,
    });
    return { accessToken, expiresIn: SESSION_TTL_SEC, customer };
  }

  private hash(phone: string, code: string) {
    return createHmac('sha256', this.secret)
      .update(`${phone}:${code}`)
      .digest('hex');
  }
}
