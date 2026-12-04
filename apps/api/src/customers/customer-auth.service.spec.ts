import type { ConfigService } from '@nestjs/config';
import type { SmsClient } from '../notifications/sms.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { CustomerAuthService } from './customer-auth.service.js';

function setup(smsSend: () => Promise<void>) {
  const prisma = {
    customerLoginCode: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const sms = { enabled: true, send: vi.fn(smsSend) };
  const env: Record<string, string> = {
    AUTH_SECRET: 'x'.repeat(32),
    NODE_ENV: 'production',
    SHOP_NAME: 'Blade & Craft',
  };
  const config = { get: (k: string) => env[k] };
  const service = new CustomerAuthService(
    prisma as unknown as PrismaService,
    sms as unknown as SmsClient,
    config as unknown as ConfigService<never, true>,
  );
  return { service, prisma, sms };
}

describe('CustomerAuthService.requestCode', () => {
  it('sends the code by SMS', async () => {
    const { service, sms } = setup(() => Promise.resolve());
    await expect(service.requestCode('067 000 00 00')).resolves.toEqual({
      retryAfterSec: 60,
    });
    expect((sms.send.mock.calls[0] as unknown[])[1]).toMatch(
      /код для входу \d{6}/,
    );
  });

  it('drops the stored code and answers 503 when the SMS fails, so a retry is not blocked', async () => {
    const { service, prisma } = setup(() =>
      Promise.reject(new Error('TurboSMS down')),
    );
    await expect(service.requestCode('067 000 00 00')).rejects.toMatchObject({
      status: 503,
    });
    expect(prisma.customerLoginCode.deleteMany).toHaveBeenCalledWith({
      where: { phone: '+380670000000' },
    });
  });
});
