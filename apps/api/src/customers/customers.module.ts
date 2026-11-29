import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { CustomerAuthService } from './customer-auth.service.js';
import {
  CustomerAuthController,
  MeController,
} from './customers.controller.js';

@Module({
  imports: [BookingsModule, NotificationsModule],
  controllers: [CustomerAuthController, MeController],
  providers: [CustomerAuthService],
})
export class CustomersModule {}
