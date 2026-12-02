import { Controller, Get } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { SkipThrottle } from '@nestjs/throttler';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorService,
} from '@nestjs/terminus';
import { PrismaService } from '../prisma/prisma.service.js';
import { MigrationsService } from './migrations.service.js';

@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly indicator: HealthIndicatorService,
    private readonly prisma: PrismaService,
    private readonly migrations: MigrationsService,
  ) {}

  @Get()
  @HealthCheck()
  check() {
    return this.health.check([
      async () => {
        const db = this.indicator.check('database');
        try {
          await this.prisma.$queryRaw`SELECT 1`;
          return db.up();
        } catch {
          return db.down();
        }
      },
      // База без нових таблиць: API живе, але запити падатимуть. Показуємо, чого бракує
      async () => {
        const indicator = this.indicator.check('migrations');
        const pending = await this.migrations.pending().catch(() => []);
        return pending.length === 0
          ? indicator.up()
          : indicator.down({ pending, fix: 'npm run db:migrate' });
      },
    ]);
  }
}
