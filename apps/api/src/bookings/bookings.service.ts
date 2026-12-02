import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AuthorizationService } from '@nestjs/authorization';
import {
  addDays,
  normalizePhone,
  zonedToUtc,
  type AdminBooking,
  type AdminBookingCreateInput,
  type Availability,
  type AdminBookingsQuery,
  type BookingCreateInput,
  type BookingCreated,
  type BookingDetails,
  type BookingStatus,
} from '@barbershop/shared';
import { StaffPolicy } from '../auth/staff.policy.js';
import type { StaffUser } from '../auth/user.js';
import { isBookingOverlap } from '../common/prisma-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ACTIVE_STATUSES,
  AvailabilityService,
  SlotTakenException,
} from '../scheduling/availability.service.js';
import {
  BookingEvent,
  type BookingEventName,
  type BookingEventPayload,
} from './booking.events.js';
import {
  bookingSelect,
  canCustomerChange,
  toAdminBooking,
  toBookingDetails,
  type BookingRow,
} from './bookings.mapper.js';
import { createManageToken, hashManageToken } from './manage-token.js';

/** Як клієнт посилається на свій запис: секретним токеном або з кабінету */
export type BookingRef = { token: string } | { customerId: string; id: string };

// Дозволені переходи статусу з адмінки
const TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'],
  CONFIRMED: ['CANCELLED', 'COMPLETED', 'NO_SHOW', 'PENDING'],
  CANCELLED: [],
  COMPLETED: ['NO_SHOW'],
  NO_SHOW: ['COMPLETED'],
};

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly authorization: AuthorizationService,
    private readonly events: EventEmitter2,
  ) {}

  /**
   * Запис клієнта, що увійшов за SMS-кодом. Телефон з сесії: записати можна лише себе.
   * Гостьового запису немає: без сесії маршрут відповідає 401.
   */
  async createForCustomer(
    customer: { id: string; name: string; phone: string },
    input: BookingCreateInput,
  ): Promise<BookingCreated> {
    // Пастка для ботів спрацювала: відповідаємо як на невалідний запит
    if (input.website) throw new BadRequestException();
    const customerName = input.customerName ?? customer.name;
    if (!customerName || customerName.trim().length < 2) {
      throw new BadRequestException('Вкажіть ім’я');
    }

    const startsAt = new Date(input.startsAt);
    const offer = await this.availability.assertSlotAvailable(
      input.barberId,
      input.serviceId,
      startsAt,
    );
    const created = await this.insert({
      barberId: input.barberId,
      serviceId: input.serviceId,
      startsAt,
      durationMin: offer.durationMin,
      priceCents: offer.priceCents,
      customerName,
      customerPhone: customer.phone,
      comment: input.comment,
      status: 'PENDING',
    });
    this.emit(BookingEvent.Created, {
      bookingId: created.id,
      by: 'customer',
      manageToken: created.manageToken,
    });
    return created;
  }

  /**
   * Запис від персоналу: дзвінок або клієнт «з вулиці». Робочі години й мінімальний час
   * до візиту не перевіряються (персонал знає краще), але перетин з іншими записами так.
   */
  async createByStaff(
    user: StaffUser,
    input: AdminBookingCreateInput,
  ): Promise<AdminBooking> {
    await this.authorization.authorize(StaffPolicy, 'manageBooking', user, {
      barberId: input.barberId,
    });
    const startsAt = new Date(input.startsAt);
    // Минулий час дозволяємо лише в межах доби: щоб внести візит, який уже відбувся сьогодні
    if (startsAt.getTime() < Date.now() - 24 * 3600_000) {
      throw new BadRequestException(
        'Не можна створити запис більш ніж добу тому',
      );
    }
    const offer = await this.availability.offer(
      input.barberId,
      input.serviceId,
    );
    const created = await this.insert({
      ...input,
      startsAt,
      durationMin: offer.durationMin,
      priceCents: offer.priceCents,
      status: input.status,
      keepCustomerName: true,
    });
    this.emit(BookingEvent.Created, {
      bookingId: created.id,
      by: 'staff',
      manageToken: created.manageToken,
    });
    const row = await this.prisma.booking.findUniqueOrThrow({
      where: { id: created.id },
      select: bookingSelect,
    });
    return toAdminBooking(row);
  }

  private async insert(b: {
    barberId: string;
    serviceId: string;
    startsAt: Date;
    durationMin: number;
    priceCents: number;
    customerName: string;
    customerPhone: string;
    comment?: string;
    status: BookingStatus;
    /** Запис від персоналу: не перезаписуємо ім’я, яке клієнт сам вказав у кабінеті */
    keepCustomerName?: boolean;
  }): Promise<BookingCreated> {
    const endsAt = new Date(b.startsAt.getTime() + b.durationMin * 60_000);
    const phone = normalizePhone(b.customerPhone);
    const { token, hash } = createManageToken();

    try {
      const row = await this.prisma.$transaction(async (tx) => {
        // Повторна перевірка перетину в транзакції. Якщо два запити пройдуть її одночасно,
        // другий insert зупинить exclusion constraint "Booking_no_overlap".
        const clash = await tx.booking.findFirst({
          where: {
            barberId: b.barberId,
            status: { in: [...ACTIVE_STATUSES] },
            startsAt: { lt: endsAt },
            endsAt: { gt: b.startsAt },
          },
          select: { id: true },
        });
        if (clash) throw new SlotTakenException();

        const customer = await tx.customer.upsert({
          where: { phone },
          update: b.keepCustomerName ? {} : { name: b.customerName },
          create: { phone, name: b.customerName },
          select: { id: true, name: true },
        });
        if (b.keepCustomerName && !customer.name) {
          await tx.customer.update({
            where: { id: customer.id },
            data: { name: b.customerName },
          });
        }
        return tx.booking.create({
          data: {
            barberId: b.barberId,
            serviceId: b.serviceId,
            customerId: customer.id,
            startsAt: b.startsAt,
            endsAt,
            status: b.status,
            priceCents: b.priceCents,
            comment: b.comment || null,
            manageTokenHash: hash,
          },
          select: bookingSelect,
        });
      });
      return { ...toBookingDetails(row), manageToken: token };
    } catch (e) {
      if (isBookingOverlap(e)) throw new SlotTakenException();
      throw e;
    }
  }

  // ---------- Клієнт за посиланням ----------

  async find(ref: BookingRef): Promise<BookingDetails> {
    return toBookingDetails(await this.resolve(ref));
  }

  async cancel(ref: BookingRef): Promise<BookingDetails> {
    const row = await this.resolve(ref);
    this.assertCustomerCanChange(row);
    // Умовне оновлення: якщо статус змінився паралельно, нічого не скасуємо двічі
    const { count } = await this.prisma.booking.updateMany({
      where: { id: row.id, status: { in: [...ACTIVE_STATUSES] } },
      data: { status: 'CANCELLED' },
    });
    if (count === 0) throw new ConflictException('Запис уже не активний');
    this.emit(BookingEvent.Cancelled, { bookingId: row.id, by: 'customer' });
    return this.find(ref);
  }

  async reschedule(
    ref: BookingRef,
    startsAtIso: string,
  ): Promise<BookingDetails> {
    const row = await this.resolve(ref);
    this.assertCustomerCanChange(row);
    const startsAt = new Date(startsAtIso);
    const offer = await this.availability.assertSlotAvailable(
      row.barberId,
      row.serviceId,
      startsAt,
      row.id,
    );
    try {
      const { count } = await this.prisma.booking.updateMany({
        where: { id: row.id, status: { in: [...ACTIVE_STATUSES] } },
        data: {
          startsAt,
          endsAt: new Date(startsAt.getTime() + offer.durationMin * 60_000),
          reminderSentAt: null,
        },
      });
      if (count === 0) throw new ConflictException('Запис уже не активний');
    } catch (e) {
      if (isBookingOverlap(e)) throw new SlotTakenException();
      throw e;
    }
    this.emit(BookingEvent.Rescheduled, { bookingId: row.id, by: 'customer' });
    return this.find(ref);
  }

  /** Вільний час для перенесення: власний слот запису не вважається зайнятим. */
  async availabilityFor(ref: BookingRef, date: string): Promise<Availability> {
    const row = await this.resolve(ref);
    return this.availability.getAvailability({
      serviceId: row.serviceId,
      barberId: row.barberId,
      date,
      excludeBookingId: row.id,
    });
  }

  /** Записи клієнта в кабінеті: спершу майбутні, потім минулі. */
  async listForCustomer(customerId: string): Promise<BookingDetails[]> {
    const rows = await this.prisma.booking.findMany({
      where: { customerId },
      orderBy: { startsAt: 'desc' },
      take: 50,
      select: bookingSelect,
    });
    const now = Date.now();
    const upcoming = rows.filter((r) => r.startsAt.getTime() >= now).reverse();
    const past = rows.filter((r) => r.startsAt.getTime() < now);
    return [...upcoming, ...past].map((r) => toBookingDetails(r));
  }

  // ---------- Адмінка ----------

  async listForStaff(
    user: StaffUser,
    query: AdminBookingsQuery,
  ): Promise<AdminBooking[]> {
    if (query.to < query.from)
      throw new BadRequestException('Дата «до» раніша за «від»');
    if (query.to > addDays(query.from, 62))
      throw new BadRequestException('Не більше 2 місяців за раз');
    // Майстер бачить лише свої записи, хоч би що прийшло в barberId
    const barberId =
      user.role === 'ADMIN' ? query.barberId : (user.barberId ?? '__none__');
    const rows = await this.prisma.booking.findMany({
      where: {
        startsAt: {
          gte: zonedToUtc(query.from, 0),
          lt: zonedToUtc(addDays(query.to, 1), 0),
        },
        ...(barberId && { barberId }),
        ...(query.status && { status: query.status }),
      },
      orderBy: { startsAt: 'asc' },
      select: bookingSelect,
    });
    return rows.map(toAdminBooking);
  }

  async updateStatus(
    user: StaffUser,
    id: string,
    status: BookingStatus,
  ): Promise<AdminBooking> {
    const row = await this.prisma.booking.findUnique({
      where: { id },
      select: bookingSelect,
    });
    if (!row) throw new NotFoundException('Запис не знайдено');
    await this.authorization.authorize(StaffPolicy, 'manageBooking', user, row);
    if (row.status === status) return toAdminBooking(row);
    if (!TRANSITIONS[row.status].includes(status)) {
      throw new ConflictException(
        `Не можна змінити статус ${row.status} на ${status}`,
      );
    }
    // Повернення в активний статус може зіткнутися з іншим записом
    try {
      const { count } = await this.prisma.booking.updateMany({
        where: { id, status: row.status },
        data: { status },
      });
      if (count === 0)
        throw new ConflictException(
          'Запис змінили паралельно, оновіть сторінку',
        );
    } catch (e) {
      if (isBookingOverlap(e)) throw new SlotTakenException();
      throw e;
    }
    if (status === 'CANCELLED')
      this.emit(BookingEvent.Cancelled, { bookingId: id, by: 'staff' });
    const updated = await this.prisma.booking.findUniqueOrThrow({
      where: { id },
      select: bookingSelect,
    });
    return toAdminBooking(updated);
  }

  /** Запис за секретним посиланням або запис клієнта з кабінету (чужий не знайдеться). */
  private async resolve(ref: BookingRef): Promise<BookingRow> {
    const row =
      'token' in ref
        ? await this.prisma.booking.findUnique({
            where: { manageTokenHash: hashManageToken(ref.token) },
            select: bookingSelect,
          })
        : await this.prisma.booking.findFirst({
            where: { id: ref.id, customerId: ref.customerId },
            select: bookingSelect,
          });
    if (!row) throw new NotFoundException('Запис не знайдено');
    return row;
  }

  private assertCustomerCanChange(row: BookingRow) {
    if (!canCustomerChange(row)) {
      throw new ConflictException(
        'Цей запис уже не можна змінити онлайн. Зателефонуйте нам, і ми допоможемо.',
      );
    }
  }

  private emit(
    event: BookingEventName,
    payload: Omit<BookingEventPayload, 'event'>,
  ) {
    this.events.emit(event, {
      ...payload,
      event,
    } satisfies BookingEventPayload);
  }
}
