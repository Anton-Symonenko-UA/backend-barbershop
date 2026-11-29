import type { ExecutionContext } from '@nestjs/common';
import { AppThrottlerGuard } from './app-throttler.guard.js';

const SECRET = 's'.repeat(32);

// Викликаємо захищені методи напряму: перевіряємо лише, чий лічильник рахується
const guard = new AppThrottlerGuard(
  { throttlers: [] },
  {} as never,
  {} as never,
) as unknown as {
  getTracker(req: Record<string, unknown>): Promise<string>;
  shouldSkip(ctx: ExecutionContext): Promise<boolean>;
};
const ctx = (req: Record<string, unknown>) =>
  ({
    switchToHttp: () => ({ getRequest: () => req }),
  }) as unknown as ExecutionContext;

describe('AppThrottlerGuard', () => {
  beforeEach(() => {
    process.env.INTERNAL_API_SECRET = SECRET;
  });
  afterEach(() => {
    delete process.env.INTERNAL_API_SECRET;
  });

  it('counts a signed request from the site against the visitor IP', async () => {
    const req = {
      ip: '10.0.0.5',
      headers: { 'x-internal-secret': SECRET, 'x-client-ip': '203.0.113.7' },
    };
    await expect(guard.getTracker(req)).resolves.toBe('203.0.113.7');
    await expect(guard.shouldSkip(ctx(req))).resolves.toBe(false);
  });

  it('ignores a forwarded IP without the right secret, so it cannot be spoofed', async () => {
    const req = {
      ip: '198.51.100.9',
      headers: { 'x-internal-secret': 'wrong', 'x-client-ip': '1.2.3.4' },
    };
    await expect(guard.getTracker(req)).resolves.toBe('198.51.100.9');
    await expect(guard.shouldSkip(ctx(req))).resolves.toBe(false);
  });

  it('does not limit the site’s own cached requests without a visitor', async () => {
    const req = { ip: '10.0.0.5', headers: { 'x-internal-secret': SECRET } };
    await expect(guard.shouldSkip(ctx(req))).resolves.toBe(true);
  });
});
