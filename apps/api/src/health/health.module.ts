import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller.js';
import { MigrationsService } from './migrations.service.js';

@Module({
  imports: [TerminusModule],
  controllers: [HealthController],
  providers: [MigrationsService],
})
export class HealthModule {}
