import 'dotenv/config';
import { Test } from '@nestjs/testing';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import {
  addDays,
  normalizePhone,
  utcToZoned,
  weekdayOf,
} from '@barbershop/shared';
import { AppModule } from '../src/app.module.js';
import { CustomerAuthService } from '../src/customers/customer-auth.service.js';
import { isBookingOverlap } from '../src/common/prisma-errors.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { configureApp } from '../src/setup.js';

// Працює з базою з DATABASE_URL (npm run db:start && npm run db:migrate).
// Створює власні дані з префіксом e2e- і прибирає їх після себе.

const run = `e2e-${Date.now().toString(36)}`;

/** Видає код входу, перехоплюючи HMAC: так тест знає код, не читаючи SMS. */
async function issueCode(
  service: CustomerAuthService,
  phone: string,
): Promise<string> {
  const hmac = (
    service as unknown as { hash: (p: string, c: string) => string }
  ).hash.bind(service);
  let captured = '';
  const spy = vi
    .spyOn(
      service as unknown as { hash: (p: string, c: string) => string },
      'hash',
    )
    .mockImplementation((p, c) => {
      captured = c;
      return hmac(p, c);
    });
  try {
    await service.requestCode(phone).catch(() => undefined);
  } finally {
    spy.mockRestore();
  }
  return captured;
}

describe('Booking flow (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let http: ReturnType<typeof request>;
  let serviceId: string;
  let barberA: string;
  let barberB: string;
  let date: string;
  let barberToken: string;
  let adminToken: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    http = request(app.getHttpServer());
    prisma = app.get(PrismaService);

    // Дата через 3 дні, щоб усі слоти були в майбутньому
    date = addDays(utcToZoned(new Date()).date, 3);
    const weekday = weekdayOf(date);
    const service = await prisma.service.create({
      data: {
        slug: `${run}-cut`,
        name: 'E2E стрижка',
        durationMin: 60,
        priceCents: 50000,
      },
    });
    serviceId = service.id;
    const mk = (n: string) =>
      prisma.barber.create({
        data: {
          slug: `${run}-${n}`,
          name: `E2E ${n}`,
          sortOrder: 999,
          services: { create: { serviceId } },
          workingHours: { create: { weekday, startMin: 600, endMin: 840 } }, // 10:00–14:00
        },
      });
    barberA = (await mk('a')).id;
    barberB = (await mk('b')).id;

    const hasher = app.get(PasswordHasher);
    const barberUser = await prisma.user.create({
      data: {
        email: `${run}-barber@example.com`,
        passwordHash: await hasher.hash('barber-pass-123'),
        role: 'BARBER',
        barber: { connect: { id: barberA } },
      },
    });
    const adminUser = await prisma.user.create({
      data: {
        email: `${run}-admin@example.com`,
        passwordHash: await hasher.hash('admin-pass-123'),
        role: 'ADMIN',
      },
    });
    const tokens = app.get(TokenService);
    barberToken = (await tokens.issue(barberUser.id)).accessToken;
    adminToken = (await tokens.issue(adminUser.id)).accessToken;
  });

  afterAll(async () => {
    const barberIds = [barberA, barberB].filter(Boolean);
    await prisma.booking.deleteMany({ where: { barberId: { in: barberIds } } });
    await prisma.customer.deleteMany({
      where: { name: { startsWith: 'E2E' } },
    });
    await prisma.timeOff.deleteMany({ where: { barberId: { in: barberIds } } });
    await prisma.user.deleteMany({ where: { email: { startsWith: run } } });
    await prisma.barber.deleteMany({ where: { id: { in: barberIds } } });
    await prisma.service.deleteMany({ where: { slug: { startsWith: run } } });
    await app.close();
  });

  // Записуватися може лише клієнт, що увійшов: токен на кожен номер, як після SMS-коду
  const sessions = new Map<string, string>();
  const customerToken = async (phone: string) => {
    const normalized = normalizePhone(phone);
    if (!sessions.has(normalized)) {
      const customer = await prisma.customer.upsert({
        where: { phone: normalized },
        update: {},
        create: { phone: normalized, name: 'E2E Клієнт' },
        select: { id: true, name: true, phone: true },
      });
      sessions.set(
        normalized,
        app.get(CustomerAuthService).sessionFor(customer).accessToken,
      );
    }
    return sessions.get(normalized)!;
  };

  // Повертає проміс з .expect(код), як у supertest: тести лишаються короткими
  const book = (
    barberId: string,
    startsAt: string,
    phone = '067 000 00 01',
  ) => {
    const res = customerToken(phone).then((token) =>
      http
        .post('/api/me/bookings')
        .auth(token, { type: 'bearer' })
        .send({ barberId, serviceId, startsAt }),
    );
    return Object.assign(res, {
      expect: (status: number) =>
        res.then((r) => {
          expect(r.status, JSON.stringify(r.body)).toBe(status);
          return r;
        }),
    });
  };

  it('does not let a guest book, even by calling the API directly', async () => {
    const { body: avail } = await http
      .get('/api/availability')
      .query({ serviceId, date, barberId: barberA });
    const body = {
      barberId: barberA,
      serviceId,
      startsAt: avail.slots[0].startsAt,
    };
    await http.post('/api/me/bookings').send(body).expect(401);
    // Старого публічного маршруту більше немає
    await http.post('/api/bookings').send(body).expect(404);
    // Персонал записує клієнтів через адмінку, а не як клієнт
    await http
      .post('/api/me/bookings')
      .auth(adminToken, { type: 'bearer' })
      .send(body)
      .expect(403);
  });

  it('lists free slots for every barber who does the service', async () => {
    const res = await http
      .get('/api/availability')
      .query({ serviceId, date })
      .expect(200);
    // 10:00–14:00, послуга 60 хв, крок 15: від 10:00 до 13:00 включно
    expect(res.body.slots).toHaveLength(13);
    expect(res.body.slots[0].barberIds.sort()).toEqual(
      [barberA, barberB].sort(),
    );
  });

  it('books a slot, then refuses an overlapping one with 409', async () => {
    const { body: avail } = await http
      .get('/api/availability')
      .query({ serviceId, date, barberId: barberA });
    const first = avail.slots[0].startsAt;
    const created = await book(barberA, first).expect(201);
    expect(created.body).toMatchObject({
      status: 'PENDING',
      priceCents: 50000,
      canChange: true,
    });
    expect(created.body.manageToken).toMatch(/^[A-Za-z0-9_-]{43}$/);

    // 10:30 перетинається з 10:00–11:00
    await book(barberA, avail.slots[2].startsAt, '067 000 00 02').expect(409);
    // Інший майстер у той самий час вільний
    await book(barberB, first, '067 000 00 03').expect(201);

    const after = await http
      .get('/api/availability')
      .query({ serviceId, date, barberId: barberA });
    expect(
      after.body.slots.map((s: { startsAt: string }) => s.startsAt),
    ).not.toContain(first);
  });

  it('lets only one of several simultaneous requests take a slot', async () => {
    const { body: avail } = await http
      .get('/api/availability')
      .query({ serviceId, date, barberId: barberB });
    const slot = avail.slots.at(-1).startsAt;
    const results = await Promise.all(
      [1, 2, 3, 4].map((i) => book(barberB, slot, `067 000 01 0${i}`)),
    );
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      201, 409, 409, 409,
    ]);
  });

  it('is backed by the database: overlapping inserts violate the exclusion constraint', async () => {
    const customer = await prisma.customer.create({
      data: { name: 'E2E direct', phone: `+${Date.now()}` },
    });
    const base = {
      barberId: barberA,
      serviceId,
      customerId: customer.id,
      priceCents: 1,
    };
    const startsAt = new Date(`${addDays(date, 1)}T08:00:00Z`);
    await prisma.booking.create({
      data: {
        ...base,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 3600_000),
        manageTokenHash: `${run}-1`,
      },
    });
    const clash = prisma.booking.create({
      data: {
        ...base,
        startsAt: new Date(startsAt.getTime() + 1800_000),
        endsAt: new Date(startsAt.getTime() + 5400_000),
        manageTokenHash: `${run}-2`,
      },
    });
    await expect(clash).rejects.toSatisfy(isBookingOverlap);
  });

  it('manages a booking by its secret link: view, reschedule, cancel', async () => {
    const { body: avail } = await http
      .get('/api/availability')
      .query({ serviceId, date, barberId: barberB });
    const created = await book(
      barberB,
      avail.slots[0].startsAt,
      '067 000 02 01',
    ).expect(201);
    const token = created.body.manageToken;

    await http.get(`/api/bookings/manage/${token}`).expect(200);
    await http.get(`/api/bookings/manage/${'x'.repeat(43)}`).expect(404);

    const { body: free } = await http
      .get('/api/availability')
      .query({ serviceId, date, barberId: barberB });
    // Перенесення на 15 хвилин пізніше перетинається лише з самим собою: дозволено
    const moved = await http
      .post(`/api/bookings/manage/${token}/reschedule`)
      .send({
        startsAt: new Date(
          new Date(created.body.startsAt).getTime() + 15 * 60_000,
        ).toISOString(),
      });
    expect(moved.status, JSON.stringify(free)).toBe(200);

    const cancelled = await http
      .post(`/api/bookings/manage/${token}/cancel`)
      .expect(200);
    expect(cancelled.body).toMatchObject({
      status: 'CANCELLED',
      canChange: false,
    });
    await http.post(`/api/bookings/manage/${token}/cancel`).expect(409);
  });

  it('rejects bad input and bots', async () => {
    const token = await customerToken('067 000 00 09');
    await http
      .post('/api/me/bookings')
      .auth(token, { type: 'bearer' })
      .send({ barberId: barberA })
      .expect(400);
    const { body: avail } = await http
      .get('/api/availability')
      .query({ serviceId, date, barberId: barberA });
    await http
      .post('/api/me/bookings')
      .auth(token, { type: 'bearer' })
      .send({
        barberId: barberA,
        serviceId,
        startsAt: avail.slots.at(-1).startsAt,
        website: 'spam',
      })
      .expect(400);
  });

  it('lets only signed-in customers leave a review, published right away', async () => {
    const text = `E2E відгук ${run}: чудова стрижка, дякую`;
    const review = { rating: 5, text };
    // Гість: ні через новий маршрут, ні через старий публічний
    await http.post('/api/me/reviews').send(review).expect(401);
    await http.post('/api/reviews').send(review).expect(404);
    // Персонал не пише відгуки як клієнт
    await http
      .post('/api/me/reviews')
      .auth(adminToken, { type: 'bearer' })
      .send(review)
      .expect(403);

    const token = await customerToken('067 000 05 01');
    await http
      .post('/api/me/reviews')
      .auth(token, { type: 'bearer' })
      .send(review)
      .expect(201);
    const { body } = await http.get('/api/reviews').expect(200);
    const mine = body.items.find((r: { text: string }) => r.text === text);
    // Ім’я з профілю клієнта, а не з форми
    expect(mine?.authorName).toBe('E2E Клієнт');
    const row = await prisma.review.findFirstOrThrow({ where: { text } });
    expect(row.customerId).not.toBeNull();
    await prisma.review.deleteMany({ where: { text } });
  });

  describe('customer sign-in by SMS code', () => {
    const phone = '067 000 02 01'; // той самий, що й у тесті керування записом

    it('does not hand out codes without an SMS provider outside development', async () => {
      const res = await http
        .post('/api/customer-auth/code')
        .send({ phone })
        .expect(503);
      expect(res.body.devCode).toBeUndefined();
    });

    it('signs in with a one-time code and shows only own bookings', async () => {
      await prisma.customerLoginCode.deleteMany({
        where: { phone: '+380670000201' },
      });
      const service = app.get(CustomerAuthService);
      // Код читаємо через сервіс напряму: у тестах SMS не надсилаються
      const code = await issueCode(service, '+380670000201');
      await http
        .post('/api/customer-auth/verify')
        .send({ phone, code: code === '000000' ? '111111' : '000000' })
        .expect(401);

      const ok = await http
        .post('/api/customer-auth/verify')
        .send({ phone, code })
        .expect(200);
      expect(ok.body.customer.phone).toBe('+380670000201');
      // Код одноразовий
      await http
        .post('/api/customer-auth/verify')
        .send({ phone, code })
        .expect(401);

      const token = ok.body.accessToken;
      const mine = await http
        .get('/api/me/bookings')
        .auth(token, { type: 'bearer' })
        .expect(200);
      expect(mine.body.length).toBeGreaterThan(0);
      expect(
        mine.body.every((b: { customerName: string }) =>
          b.customerName.startsWith('E2E'),
        ),
      ).toBe(true);

      // Клієнт не бачить адмінку, а персонал не бачить кабінет клієнта
      await http
        .get('/api/admin/bookings')
        .query({ from: date, to: date })
        .auth(token, { type: 'bearer' })
        .expect(403);
      await http
        .get('/api/me/bookings')
        .auth(adminToken, { type: 'bearer' })
        .expect(403);

      // Чужий запис з кабінету не знайдеться
      const other = await prisma.booking.findFirstOrThrow({
        where: {
          customer: { phone: { not: '+380670000201' } },
          barberId: { in: [barberA, barberB] },
        },
      });
      await http
        .post(`/api/me/bookings/${other.id}/cancel`)
        .auth(token, { type: 'bearer' })
        .expect(404);
    });

    it('stops accepting a code after five wrong attempts', async () => {
      await prisma.customerLoginCode.deleteMany({
        where: { phone: '+380670000299' },
      });
      const code = await issueCode(
        app.get(CustomerAuthService),
        '+380670000299',
      );
      const wrong = code === '123456' ? '654321' : '123456';
      for (let i = 0; i < 5; i++) {
        await http
          .post('/api/customer-auth/verify')
          .send({ phone: '+380670000299', code: wrong })
          .expect(401);
      }
      await http
        .post('/api/customer-auth/verify')
        .send({ phone: '+380670000299', code })
        .expect(401);
    });
  });

  describe('admin', () => {
    it('requires sign-in', async () => {
      await http
        .get('/api/admin/bookings')
        .query({ from: date, to: date })
        .expect(401);
      await http
        .post('/api/auth/login')
        .send({ email: `${run}-admin@example.com`, password: 'nope' })
        .expect(401);
      const login = await http
        .post('/api/auth/login')
        .send({ email: `${run}-ADMIN@example.com`, password: 'admin-pass-123' })
        .expect(200);
      const me = await http
        .get('/api/auth/me')
        .auth(login.body.accessToken, { type: 'bearer' })
        .expect(200);
      expect(me.body.role).toBe('ADMIN');
    });

    it('shows a barber only their own bookings, an admin all of them', async () => {
      const mine = await http
        .get('/api/admin/bookings')
        .query({ from: date, to: date, barberId: barberB })
        .auth(barberToken, { type: 'bearer' })
        .expect(200);
      expect(mine.body.length).toBeGreaterThan(0);
      expect(
        mine.body.every(
          (b: { barber: { id: string } }) => b.barber.id === barberA,
        ),
      ).toBe(true);

      const all = await http
        .get('/api/admin/bookings')
        .query({ from: date, to: date })
        .auth(adminToken, { type: 'bearer' })
        .expect(200);
      const ids = new Set(
        all.body.map((b: { barber: { id: string } }) => b.barber.id),
      );
      expect(ids.has(barberA) && ids.has(barberB)).toBe(true);
    });

    it('lets a barber change only their own bookings and schedule', async () => {
      const { body } = await http
        .get('/api/admin/bookings')
        .query({ from: date, to: date })
        .auth(adminToken, { type: 'bearer' });
      const own = body.find(
        (b: { barber: { id: string } }) => b.barber.id === barberA,
      );
      const other = body.find(
        (b: { barber: { id: string }; status: string }) =>
          b.barber.id === barberB && b.status === 'PENDING',
      );

      await http
        .patch(`/api/admin/bookings/${own.id}/status`)
        .send({ status: 'CONFIRMED' })
        .auth(barberToken, { type: 'bearer' })
        .expect(200);
      await http
        .patch(`/api/admin/bookings/${other.id}/status`)
        .send({ status: 'CONFIRMED' })
        .auth(barberToken, { type: 'bearer' })
        .expect(403);

      await http
        .put(`/api/admin/barbers/${barberB}/hours`)
        .send([{ weekday: 1, startMin: 600, endMin: 720 }])
        .auth(barberToken, { type: 'bearer' })
        .expect(403);
      await http
        .post('/api/admin/services')
        .send({
          slug: `${run}-x`,
          name: 'Нова',
          durationMin: 30,
          priceCents: 100,
        })
        .auth(barberToken, { type: 'bearer' })
        .expect(403);
      await http
        .post('/api/admin/services')
        .send({
          slug: `${run}-x`,
          name: 'Нова',
          durationMin: 30,
          priceCents: 100,
        })
        .auth(adminToken, { type: 'bearer' })
        .expect(201);
    });

    it('lets staff book a phone client, still refusing overlaps', async () => {
      const startsAt = new Date(`${addDays(date, 2)}T15:00:00Z`).toISOString();
      const body = {
        barberId: barberA,
        serviceId,
        startsAt,
        customerName: 'E2E Дзвінок',
        customerPhone: '067 000 03 01',
      };
      const created = await http
        .post('/api/admin/bookings')
        .send(body)
        .auth(barberToken, { type: 'bearer' })
        .expect(201);
      expect(created.body.status).toBe('CONFIRMED');
      await http
        .post('/api/admin/bookings')
        .send({ ...body, customerPhone: '067 000 03 02' })
        .auth(adminToken, { type: 'bearer' })
        .expect(409);
      // Майстер не може записати клієнта до іншого майстра
      await http
        .post('/api/admin/bookings')
        .send({ ...body, barberId: barberB })
        .auth(barberToken, { type: 'bearer' })
        .expect(403);
    });

    it('does not overwrite the name a customer set when staff books them', async () => {
      const phone = '067 000 04 01';
      await customerToken(phone); // клієнт уже є з ім’ям «E2E Клієнт»
      await http
        .post('/api/admin/bookings')
        .send({
          barberId: barberB,
          serviceId,
          startsAt: new Date(`${addDays(date, 2)}T12:00:00Z`).toISOString(),
          customerName: 'E2E Інше ім’я',
          customerPhone: phone,
        })
        .auth(adminToken, { type: 'bearer' })
        .expect(201);
      const customer = await prisma.customer.findUniqueOrThrow({
        where: { phone: normalizePhone(phone) },
      });
      expect(customer.name).toBe('E2E Клієнт');
    });

    it('counts bookings that fall into new time off', async () => {
      const res = await http
        .post(`/api/admin/barbers/${barberA}/time-off`)
        .send({
          startsAt: new Date(`${addDays(date, 2)}T00:00:00Z`).toISOString(),
          endsAt: new Date(`${addDays(date, 3)}T00:00:00Z`).toISOString(),
        })
        .auth(adminToken, { type: 'bearer' })
        .expect(201);
      expect(res.body.conflictingBookings).toBe(1);
    });

    it('creates a sign-in for a barber, who can then change the password', async () => {
      const email = `${run}-new@example.com`;
      const res = await http
        .put(`/api/admin/barbers/${barberB}/account`)
        .send({ email, password: 'first-pass-123' })
        .auth(adminToken, { type: 'bearer' })
        .expect(200);
      expect(res.body.accountEmail).toBe(email);
      await http
        .put(`/api/admin/barbers/${barberB}/account`)
        .send({ email, password: 'first-pass-123' })
        .auth(barberToken, { type: 'bearer' })
        .expect(403);

      const login = await http
        .post('/api/auth/login')
        .send({ email, password: 'first-pass-123' })
        .expect(200);
      const token = login.body.accessToken;
      await http
        .post('/api/auth/password')
        .send({ currentPassword: 'wrong-pass', newPassword: 'second-pass-123' })
        .auth(token, { type: 'bearer' })
        .expect(403);
      await http
        .post('/api/auth/password')
        .send({
          currentPassword: 'first-pass-123',
          newPassword: 'second-pass-123',
        })
        .auth(token, { type: 'bearer' })
        .expect(204);
      await http
        .post('/api/auth/login')
        .send({ email, password: 'second-pass-123' })
        .expect(200);
    });

    it('does not allow reviving a cancelled booking', async () => {
      const { body } = await http
        .get('/api/admin/bookings')
        .query({ from: date, to: date, status: 'CANCELLED' })
        .auth(adminToken, { type: 'bearer' });
      await http
        .patch(`/api/admin/bookings/${body[0].id}/status`)
        .send({ status: 'CONFIRMED' })
        .auth(adminToken, { type: 'bearer' })
        .expect(409);
    });
  });
});
