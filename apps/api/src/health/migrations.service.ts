import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { PrismaService } from '../prisma/prisma.service.js';

// Чи застосовано до бази всі міграції з prisma/migrations. Без цього після git pull
// API стартує, /health каже «ok», а запити падають з 500 (немає нових таблиць),
// і сайт показує «Онлайн-запис тимчасово недоступний» без жодної підказки.
// Шлях однаковий для src (тести) і dist: <src|dist>/health → ../../prisma/migrations.
const MIGRATIONS_DIR = join(import.meta.dirname, '../../prisma/migrations');

@Injectable()
export class MigrationsService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Migrations');

  constructor(private readonly prisma: PrismaService) {}

  /** Назви міграцій, які є в коді, але не застосовані до бази. Порожньо — усе гаразд. */
  async pending(): Promise<string[]> {
    let expected: string[];
    try {
      const entries = await readdir(MIGRATIONS_DIR, { withFileTypes: true });
      expected = entries.filter((e) => e.isDirectory()).map((e) => e.name);
    } catch {
      return []; // папки немає (незвичний деплой): перевірити нема з чим
    }
    let applied: string[] = [];
    try {
      const rows = await this.prisma.$queryRaw<{ migration_name: string }[]>`
        SELECT migration_name FROM "_prisma_migrations"
        WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
      applied = rows.map((r) => r.migration_name);
    } catch {
      // Таблиці _prisma_migrations немає: база зовсім порожня
    }
    return expected.filter((m) => !applied.includes(m)).sort();
  }

  async onApplicationBootstrap() {
    try {
      const pending = await this.pending();
      if (pending.length > 0) {
        this.logger.error(
          `База не оновлена, не застосовано міграції: ${pending.join(', ')}. ` +
            'Запусти npm run db:migrate (у продакшні: npx prisma migrate deploy).',
        );
      }
    } catch (e) {
      this.logger.warn(
        `Не вдалося перевірити міграції: ${(e as Error).message}`,
      );
    }
  }
}
