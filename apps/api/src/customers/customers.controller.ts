import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Throttle } from '@nestjs/throttler';
import {
  bookingCreateSchema,
  bookingRescheduleSchema,
  customerCodeRequestSchema,
  customerCodeVerifySchema,
  customerProfileSchema,
  localDateQuerySchema,
  type Availability,
  type BookingCreateInput,
  type BookingCreated,
  type BookingDetails,
  type BookingRescheduleInput,
  type CustomerCodeRequest,
  type CustomerCodeSent,
  type CustomerCodeVerify,
  type CustomerProfile,
  type CustomerProfileInput,
  type CustomerSession,
} from '@barbershop/shared';
import { CustomerPolicy } from '../auth/staff.policy.js';
import type { CustomerUser } from '../auth/user.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { idParam } from '../common/schemas.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CustomerAuthService } from './customer-auth.service.js';

@Public()
@Controller('customer-auth')
export class CustomerAuthController {
  constructor(private readonly auth: CustomerAuthService) {}

  // SMS коштують грошей: 3 коди за 10 хвилин з однієї IP (плюс 60 с між кодами на номер)
  @Post('code')
  @HttpCode(200)
  @Throttle({ default: { limit: 3, ttl: 10 * 60_000 } })
  requestCode(
    @Body({ schema: customerCodeRequestSchema }) body: CustomerCodeRequest,
  ): Promise<CustomerCodeSent> {
    return this.auth.requestCode(body.phone);
  }

  @Post('verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 10 * 60_000 } })
  verify(
    @Body({ schema: customerCodeVerifySchema }) body: CustomerCodeVerify,
  ): Promise<CustomerSession> {
    return this.auth.verify(body.phone, body.code);
  }
}

/** Кабінет клієнта: профіль і власні записи. Чужі записи просто не знаходяться (404). */
@Controller('me')
@Can(CustomerPolicy, 'customer')
export class MeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
  ) {}

  @Get()
  profile(@CurrentUser() user: CustomerUser): CustomerProfile {
    return { id: user.id, name: user.name, phone: user.phone };
  }

  @Patch()
  async update(
    @CurrentUser() user: CustomerUser,
    @Body({ schema: customerProfileSchema }) body: CustomerProfileInput,
  ): Promise<CustomerProfile> {
    return this.prisma.customer.update({
      where: { id: user.id },
      data: { name: body.name },
      select: { id: true, name: true, phone: true },
    });
  }

  @Get('bookings')
  list(@CurrentUser() user: CustomerUser): Promise<BookingDetails[]> {
    return this.bookings.listForCustomer(user.id);
  }

  // Запис лише для того, хто увійшов. Захист від спаму: 5 записів за 10 хвилин
  @Post('bookings')
  @Throttle({ default: { limit: 5, ttl: 10 * 60_000 } })
  book(
    @CurrentUser() user: CustomerUser,
    @Body({ schema: bookingCreateSchema }) body: BookingCreateInput,
  ): Promise<BookingCreated> {
    return this.bookings.createForCustomer(user, body);
  }

  @Get('bookings/:id/availability')
  @Header('Cache-Control', 'no-store')
  availability(
    @CurrentUser() user: CustomerUser,
    @Param('id', { schema: idParam }) id: string,
    @Query({ schema: localDateQuerySchema }) query: { date: string },
  ): Promise<Availability> {
    return this.bookings.availabilityFor(
      { customerId: user.id, id },
      query.date,
    );
  }

  @Post('bookings/:id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: CustomerUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<BookingDetails> {
    return this.bookings.cancel({ customerId: user.id, id });
  }

  @Post('bookings/:id/reschedule')
  @HttpCode(200)
  reschedule(
    @CurrentUser() user: CustomerUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: bookingRescheduleSchema }) body: BookingRescheduleInput,
  ): Promise<BookingDetails> {
    return this.bookings.reschedule({ customerId: user.id, id }, body.startsAt);
  }
}
