# Blade & Craft

[![CI](https://github.com/Anton-Symonenko-UA/backend-barbershop/actions/workflows/ci.yml/badge.svg)](https://github.com/Anton-Symonenko-UA/backend-barbershop/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-22-339933?logo=node.js&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![NestJS](https://img.shields.io/badge/NestJS-12-E0234E?logo=nestjs)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma_7-4169E1?logo=postgresql&logoColor=white)

**English** · [Українська](#українська)

Website and booking system for a barbershop in Kyiv: a cinematic public site, online booking with SMS sign-in, a customer account and a staff admin panel. Monorepo with a Next.js frontend, a NestJS REST API and shared Zod schemas.

---

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Scripts](#scripts)
- [Testing](#testing)
- [API overview](#api-overview)
- [Deployment](#deployment)
- [Production checklist](#production-checklist)
- [Troubleshooting](#troubleshooting)
- [Conventions](#conventions)

## Features

**For customers**

- Online booking in a few taps: service → barber (or "anyone available") → nearest free day is picked automatically → time.
- Passwordless sign-in by phone and a one-time SMS code. Booking requires sign-in; the phone number comes from the session.
- Customer account: upcoming visits with reschedule and cancel, visit history.
- Secret "manage booking" link in the confirmation SMS, plus a day-before reminder.
- Reviews from signed-in customers are published immediately and shown in an endless marquee on the home page.

**For staff**

- Admin panel at `/admin` with two roles: `ADMIN` sees everything, `BARBER` sees only their own bookings and schedule.
- Day view of bookings with status changes and expected revenue; booking phone and walk-in clients.
- Services and prices, barbers, weekly working hours, time off (with a warning about bookings that fall into it), review moderation, sign-ins for barbers.
- Telegram alert to the admin on every new, cancelled or rescheduled booking and every new review.

**Under the hood**

- No double bookings: an overlap check inside a transaction, backed by a PostgreSQL exclusion constraint (`Booking_no_overlap`), so even simultaneous requests cannot take the same slot.
- Time zone aware: slots are computed in `Europe/Kyiv` across DST; money is stored in kopecks, time in UTC.
- Per-visitor rate limits even for requests the site makes on a visitor's behalf (signed `X-Client-IP`).
- SEO: service and barber pages, sitemap, robots, Open Graph image, JSON-LD (`BarberShop` with rating and reviews, `Service`, `Person`, breadcrumbs).
- Accessibility: semantic markup, visible focus, AA contrast, every animation has a reduced-motion fallback.

## Tech stack

| Layer    | Technologies                                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Frontend | Next.js 16 (App Router, Cache Components, Server Actions), React 19, Tailwind CSS 4, shadcn/ui (Base UI), motion, TanStack Query, react-hook-form                        |
| Backend  | NestJS 12 (ESM), Prisma 7, PostgreSQL, `@nestjs/authentication` (JWT, scrypt), `@nestjs/authorization` (policies), throttler, terminus, schedule, event-emitter, Swagger |
| Shared   | `@barbershop/shared`: Zod 4 schemas, response types and Kyiv time helpers, used by both the API and the site                                                             |
| Tooling  | npm workspaces, TypeScript, Vitest + Supertest, ESLint, oxlint, Prettier, GitHub Actions, Docker                                                                         |
| Services | TurboSMS (SMS), Telegram Bot API (staff alerts), Google Analytics 4 (optional), NestJS Observe (optional)                                                                |

## Architecture

```mermaid
flowchart LR
  Browser -->|pages, Server Actions| Web["apps/web<br/>Next.js"]
  Browser -->|availability| API
  Web -->|"server-side fetch<br/>+ X-Internal-Secret, X-Client-IP"| API["apps/api<br/>NestJS /api"]
  API --> DB[(PostgreSQL)]
  API -->|codes, confirmations, reminders| SMS[TurboSMS]
  API -->|alerts| TG[Telegram]
  Shared["packages/shared<br/>Zod schemas, types"] -.-> Web
  Shared -.-> API
```

```
.
├── apps/
│   ├── api/                 NestJS REST API (prefix /api, Swagger at /api/docs)
│   │   ├── prisma/          schema, migrations, seed
│   │   ├── src/             one module per feature: auth, bookings, customers, barbers,
│   │   │                    services, reviews, scheduling, notifications, health
│   │   └── test/            e2e tests against a real database
│   └── web/                 Next.js site and admin panel
│       └── src/
│           ├── app/         routes: /, /booking, /account, /login, /admin, /services, /barbers, /reviews
│           ├── components/  site, booking, account, admin, ui (shadcn)
│           ├── config/      site.ts: brand, contacts, home page content
│           └── lib/         API clients, sessions, Server Actions, analytics, JSON-LD
├── packages/shared/         Zod schemas and types shared by web and api
├── docker-compose.yml       full stack: Postgres, migrations, API, site
└── .github/workflows/ci.yml lint, unit and e2e tests, build
```

**Sessions.** Staff and customer tokens are bearer JWTs issued by the API and kept by the site in `httpOnly` cookies; the browser never sees them. Staff tokens live 12 hours, customer tokens 30 days. The API loads the user on every request, so a role change or a deleted account takes effect at once.

## Getting started

**Prerequisites:** Node.js 22 (see `.nvmrc`) and npm. Docker is not needed for local development.

```bash
git clone https://github.com/Anton-Symonenko-UA/backend-barbershop.git
cd backend-barbershop
npm install                      # also builds packages/shared
```

Create the env files and fill in the secrets:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
openssl rand -base64 32          # use for AUTH_SECRET, run again for INTERNAL_API_SECRET
```

In `apps/api/.env` set `AUTH_SECRET`, `INTERNAL_API_SECRET`, `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`. Put the same `INTERNAL_API_SECRET` into `apps/web/.env.local`.

Start a local database, apply migrations and add sample data:

```bash
npm run db:start                 # local Postgres via `prisma dev`, no Docker
npm run db:migrate
npm run db:seed                  # services, barbers with hours, admin user, sample reviews
```

Run everything:

```bash
npm run dev
```

| URL                              | What                                                           |
| -------------------------------- | -------------------------------------------------------------- |
| http://localhost:3000            | Site                                                           |
| http://localhost:3000/login      | Sign-in: "Customer" (SMS code) and "Team" (email and password) |
| http://localhost:3000/admin      | Admin panel                                                    |
| http://localhost:4000/api/docs   | Swagger                                                        |
| http://localhost:4000/api/health | Health: database and migrations                                |

> Without `TURBOSMS_TOKEN`, in development the sign-in code is shown on the sign-in page, so you can test customer flows locally.

## Environment variables

**`apps/api/.env`**

| Variable                                       | Required       | Description                                                              |
| ---------------------------------------------- | -------------- | ------------------------------------------------------------------------ |
| `DATABASE_URL`                                 | yes            | PostgreSQL connection string                                             |
| `DATABASE_POOL_MAX`                            | no (10)        | Connection pool size. Use `1` with local `prisma dev`, 10+ in production |
| `AUTH_SECRET`                                  | yes            | JWT signing key, at least 32 bytes                                       |
| `INTERNAL_API_SECRET`                          | production     | Shared with the site; lets the API trust `X-Client-IP` for rate limits   |
| `WEB_ORIGIN`                                   | yes            | Site URL, used for CORS and links in SMS                                 |
| `TRUST_PROXY`                                  | behind a proxy | Number of reverse proxies in front of the API (usually `1`)              |
| `TURBOSMS_TOKEN`, `TURBOSMS_SENDER`            | production     | SMS sign-in codes, confirmations and reminders                           |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID` | no             | Staff alerts in Telegram                                                 |
| `SHOP_NAME`, `SHOP_PHONE`                      | no             | Used in SMS texts                                                        |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`      | for seed       | First admin account created by `npm run db:seed`                         |
| `OBSERVE_APP_KEY`, `OBSERVE_APP_SECRET`        | no             | NestJS Observe telemetry (`npx @nestjs/observe link`)                    |
| `SHADOW_DATABASE_URL`                          | dev            | Shadow database for `prisma migrate dev`                                 |

**`apps/web/.env.local`**

| Variable               | Required   | Description                                             |
| ---------------------- | ---------- | ------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL`  | yes        | Public API URL, e.g. `https://api.example.com/api`      |
| `NEXT_PUBLIC_SITE_URL` | yes        | Site URL for canonical links, sitemap and Open Graph    |
| `API_URL`              | no         | Internal API URL for server-side requests, if different |
| `INTERNAL_API_SECRET`  | production | Same value as in the API                                |
| `NEXT_PUBLIC_GA_ID`    | no         | Google Analytics 4 measurement ID (`G-XXXXXXXXXX`)      |

Secrets live only in `.env` files and the hosting provider's settings; only `.env.example` is committed.

## Scripts

Run from the repository root.

| Command                        | Description                                                 |
| ------------------------------ | ----------------------------------------------------------- |
| `npm run dev`                  | Site (:3000), API (:4000) and shared package in watch mode  |
| `npm run build`                | Build shared, api and web                                   |
| `npm run lint`                 | ESLint (web) and oxlint (api)                               |
| `npm test`                     | Unit tests                                                  |
| `npm run test:e2e -w api`      | API end-to-end tests against the database in `DATABASE_URL` |
| `npm run format`               | Prettier                                                    |
| `npm run db:start` / `db:stop` | Start / stop the local database                             |
| `npm run db:migrate`           | Create and apply migrations (development)                   |
| `npm run db:seed`              | Sample data and the first admin                             |
| `npm run db:studio`            | Prisma Studio                                               |

## Testing

- **Unit tests** (Vitest) cover slot calculation across DST, time helpers, reminders, rate-limit tracking, env validation and SMS sign-in failure handling.
- **End-to-end tests** (Vitest + Supertest) boot the whole API against a real database: double booking under concurrent requests, the exclusion constraint, manage links, customer sign-in and code reuse, role checks for admins and barbers, guests being refused, reviews.
- CI runs migrations on a fresh PostgreSQL, then lint, unit tests, e2e tests and the build on every pull request and push to `main`.

Before a commit, `npm run lint`, `npm test` and `npm run build` must pass.

## API overview

All routes are prefixed with `/api`. Full schema in Swagger at `/api/docs` (disabled in production).

| Area          | Routes                                                                                                                                            | Access            |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Catalogue     | `GET /services`, `GET /barbers`, `GET /barbers/:slug`, `GET /availability`, `GET /reviews`                                                        | public            |
| Reviews       | `POST /me/reviews`                                                                                                                                | customer, limited |
| Customer auth | `POST /customer-auth/code`, `POST /customer-auth/verify`                                                                                          | public, limited   |
| Account       | `GET/PATCH /me`, `GET/POST /me/bookings`, `GET /me/bookings/:id/availability`, `POST /me/bookings/:id/cancel`, `POST /me/bookings/:id/reschedule` | customer          |
| Manage link   | `GET /bookings/manage/:token`, `GET …/availability`, `POST …/cancel`, `POST …/reschedule`                                                         | secret token      |
| Staff auth    | `POST /auth/login`, `GET /auth/me`, `POST /auth/password`                                                                                         | public / staff    |
| Admin         | `/admin/bookings`, `/admin/services`, `/admin/categories`, `/admin/barbers` (hours, time off, account), `/admin/reviews`                          | staff, by role    |
| Health        | `GET /health`                                                                                                                                     | public            |

## Deployment

**Recommended:** site on Vercel, API on Render or Railway (Docker), database on Neon.

1. Create a PostgreSQL database and copy its connection string.
2. Deploy the API from `apps/api/Dockerfile` (build context: repository root) with the variables above and `NODE_ENV=production`.
3. Run migrations as a release step: `npx prisma migrate deploy` (in `apps/api`).
4. Deploy the site with the root directory `apps/web` and its variables.
5. Check `https://<api>/api/health`: both `database` and `migrations` must be `up`.

**Self-hosted:** `docker compose up --build` starts PostgreSQL, a migration step, the API and the site. It needs a `.env` next to `docker-compose.yml` with `POSTGRES_PASSWORD`, `AUTH_SECRET` and `INTERNAL_API_SECRET`.

## Production checklist

- [ ] Real contacts and content in `apps/web/src/config/site.ts` (phone, address, Instagram, Telegram).
- [ ] `TURBOSMS_TOKEN` set and sender name registered: customers cannot sign in or book without SMS.
- [ ] Strong, distinct `AUTH_SECRET` and `INTERNAL_API_SECRET`; the same `INTERNAL_API_SECRET` on the site.
- [ ] Strong `SEED_ADMIN_PASSWORD`; sample barbers, prices and reviews replaced in the admin panel.
- [ ] `NEXT_PUBLIC_SITE_URL`, `WEB_ORIGIN` and `TRUST_PROXY` set for the real domain.
- [ ] Migrations applied, `/api/health` is `up`.
- [ ] More than one API instance? Move throttler storage to Redis (limits live in process memory).

## Troubleshooting

| Symptom                                            | Cause and fix                                                                                                      |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| "Онлайн-запис тимчасово недоступний" on `/booking` | API or database is down, or migrations are missing. In development the page shows the reason; check `/api/health`. |
| `/api/health` shows `migrations: down`             | Run `npm run db:migrate` (`npx prisma migrate deploy` in production).                                              |
| `Export … doesn't exist` from `@barbershop/shared` | Stale build of the shared package: run `npm install` or `npm run build -w @barbershop/shared`.                     |
| Random wrong results or 500s locally               | `prisma dev` serves one connection at a time: set `DATABASE_POOL_MAX=1`.                                           |
| "Too many attempts" when signing in                | Rate limit (5 sign-ins per 15 min, 3 codes per 10 min). Wait, or restart the API locally.                          |

## Conventions

- Code and commits in English, UI in Ukrainian (`lang="uk"`).
- Input validation is defined once in `packages/shared` (Zod) and used by the API (`@Body({ schema })`) and the site forms.
- Money in kopecks (`priceCents`), time in UTC, working hours in minutes from midnight.
- Colours only from tokens in `globals.css`; mobile-first, minimum width 360 px.
- API is ESM: relative imports end with `.js`.

Project rules for contributors and AI assistants are in [`CLAUDE.md`](CLAUDE.md).

---

<a id="українська"></a>

# Blade & Craft

[English](#blade--craft) · **Українська**

Сайт і система запису для барбершопу в Києві: кінематографічний публічний сайт, онлайн-запис із входом за SMS-кодом, кабінет клієнта й адмінка для команди. Монорепозиторій: фронтенд на Next.js, REST API на NestJS і спільні Zod-схеми.

---

## Зміст

- [Можливості](#можливості)
- [Технології](#технології)
- [Архітектура](#архітектура)
- [Швидкий старт](#швидкий-старт)
- [Змінні оточення](#змінні-оточення)
- [Команди](#команди)
- [Тести](#тести)
- [Огляд API](#огляд-api)
- [Деплой](#деплой)
- [Чекліст перед запуском](#чекліст-перед-запуском)
- [Типові проблеми](#типові-проблеми)
- [Домовленості](#домовленості)

## Можливості

**Для клієнтів**

- Онлайн-запис за кілька дотиків: послуга → майстер (або «будь-хто вільний») → найближчий вільний день обирається сам → час.
- Вхід без пароля: номер телефону й одноразовий код з SMS. Записатися можна лише після входу, телефон береться із сесії.
- Кабінет клієнта: майбутні візити з перенесенням і скасуванням, історія візитів.
- Секретне посилання «керувати записом» в SMS-підтвердженні та нагадування за добу.
- Відгуки від клієнтів, що увійшли, публікуються одразу й показуються безкінечною стрічкою на головній.

**Для команди**

- Адмінка на `/admin` з двома ролями: `ADMIN` бачить усе, `BARBER` лише свої записи й графік.
- Записи на день зі зміною статусу й очікуваною виручкою; запис клієнтів з дзвінка чи «з вулиці».
- Послуги й ціни, майстри, тижневий графік, вихідні (з попередженням про записи, що на них припали), модерація відгуків, входи для майстрів.
- Сповіщення адміну в Telegram про кожен новий, скасований чи перенесений запис і новий відгук.

**Усередині**

- Жодних подвійних записів: перевірка перетину в транзакції, а під нею exclusion constraint у PostgreSQL (`Booking_no_overlap`), тож навіть одночасні запити не займуть один слот.
- Часовий пояс: слоти рахуються за `Europe/Kyiv` з урахуванням переходу на літній час; гроші в копійках, час в UTC.
- Ліміти запитів для кожного відвідувача окремо, навіть коли запит до API робить сервер сайту (підписаний `X-Client-IP`).
- SEO: сторінки послуг і майстрів, sitemap, robots, Open Graph-картинка, JSON-LD (`BarberShop` з рейтингом і відгуками, `Service`, `Person`, хлібні крихти).
- Доступність: семантична розмітка, видимий фокус, контраст AA, у кожної анімації є варіант для «зменшити рух».

## Технології

| Шар         | Технології                                                                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Фронтенд    | Next.js 16 (App Router, Cache Components, Server Actions), React 19, Tailwind CSS 4, shadcn/ui (Base UI), motion, TanStack Query, react-hook-form                        |
| Бекенд      | NestJS 12 (ESM), Prisma 7, PostgreSQL, `@nestjs/authentication` (JWT, scrypt), `@nestjs/authorization` (політики), throttler, terminus, schedule, event-emitter, Swagger |
| Спільне     | `@barbershop/shared`: Zod 4-схеми, типи відповідей і хелпери київського часу для API й сайту                                                                             |
| Інструменти | npm workspaces, TypeScript, Vitest + Supertest, ESLint, oxlint, Prettier, GitHub Actions, Docker                                                                         |
| Сервіси     | TurboSMS (SMS), Telegram Bot API (сповіщення команді), Google Analytics 4 (необов'язково), NestJS Observe (необов'язково)                                                |

## Архітектура

```mermaid
flowchart LR
  Browser[Браузер] -->|сторінки, Server Actions| Web["apps/web<br/>Next.js"]
  Browser -->|вільний час| API
  Web -->|"серверні запити<br/>+ X-Internal-Secret, X-Client-IP"| API["apps/api<br/>NestJS /api"]
  API --> DB[(PostgreSQL)]
  API -->|коди, підтвердження, нагадування| SMS[TurboSMS]
  API -->|сповіщення| TG[Telegram]
  Shared["packages/shared<br/>Zod-схеми, типи"] -.-> Web
  Shared -.-> API
```

```
.
├── apps/
│   ├── api/                 REST API на NestJS (префікс /api, Swagger на /api/docs)
│   │   ├── prisma/          схема, міграції, seed
│   │   ├── src/             модуль на кожну фічу: auth, bookings, customers, barbers,
│   │   │                    services, reviews, scheduling, notifications, health
│   │   └── test/            e2e-тести на справжній базі
│   └── web/                 сайт і адмінка на Next.js
│       └── src/
│           ├── app/         маршрути: /, /booking, /account, /login, /admin, /services, /barbers, /reviews
│           ├── components/  site, booking, account, admin, ui (shadcn)
│           ├── config/      site.ts: бренд, контакти, контент головної
│           └── lib/         клієнти API, сесії, Server Actions, аналітика, JSON-LD
├── packages/shared/         Zod-схеми й типи для web і api
├── docker-compose.yml       увесь стек: Postgres, міграції, API, сайт
└── .github/workflows/ci.yml lint, unit- й e2e-тести, збірка
```

**Сесії.** Токени персоналу й клієнтів — bearer JWT від API, сайт тримає їх у `httpOnly`-cookie, браузер їх не бачить. Токен персоналу діє 12 годин, клієнта — 30 днів. API читає користувача з бази на кожен запит, тож зміна ролі чи видалення акаунта діють одразу.

## Швидкий старт

**Потрібно:** Node.js 22 (див. `.nvmrc`) і npm. Docker для локальної розробки не потрібен.

```bash
git clone https://github.com/Anton-Symonenko-UA/backend-barbershop.git
cd backend-barbershop
npm install                      # заодно збирає packages/shared
```

Створіть env-файли й заповніть секрети:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
openssl rand -base64 32          # для AUTH_SECRET, ще раз для INTERNAL_API_SECRET
```

В `apps/api/.env` задайте `AUTH_SECRET`, `INTERNAL_API_SECRET`, `SEED_ADMIN_EMAIL` і `SEED_ADMIN_PASSWORD`. Той самий `INTERNAL_API_SECRET` впишіть в `apps/web/.env.local`.

Запустіть локальну базу, застосуйте міграції й додайте тестові дані:

```bash
npm run db:start                 # локальний Postgres через `prisma dev`, без Docker
npm run db:migrate
npm run db:seed                  # послуги, майстри з графіком, адміністратор, відгуки
```

Запустіть усе:

```bash
npm run dev
```

| Адреса                           | Що це                                                   |
| -------------------------------- | ------------------------------------------------------- |
| http://localhost:3000            | Сайт                                                    |
| http://localhost:3000/login      | Вхід: «Клієнт» (код з SMS) і «Команда» (email і пароль) |
| http://localhost:3000/admin      | Адмінка                                                 |
| http://localhost:4000/api/docs   | Swagger                                                 |
| http://localhost:4000/api/health | Стан: база й міграції                                   |

> Без `TURBOSMS_TOKEN` у режимі розробки код входу показується прямо на сторінці входу, тож клієнтські сценарії можна тестувати локально.

## Змінні оточення

**`apps/api/.env`**

| Змінна                                         | Обов'язкова | Опис                                                                  |
| ---------------------------------------------- | ----------- | --------------------------------------------------------------------- |
| `DATABASE_URL`                                 | так         | Рядок підключення до PostgreSQL                                       |
| `DATABASE_POOL_MAX`                            | ні (10)     | Розмір пулу з'єднань. З локальним `prisma dev` — `1`, у продакшні 10+ |
| `AUTH_SECRET`                                  | так         | Ключ підпису JWT, щонайменше 32 байти                                 |
| `INTERNAL_API_SECRET`                          | у продакшні | Спільний із сайтом; дозволяє API довіряти `X-Client-IP` для лімітів   |
| `WEB_ORIGIN`                                   | так         | Адреса сайту для CORS і посилань в SMS                                |
| `TRUST_PROXY`                                  | за проксі   | Кількість реверс-проксі перед API (зазвичай `1`)                      |
| `TURBOSMS_TOKEN`, `TURBOSMS_SENDER`            | у продакшні | Коди входу, підтвердження й нагадування в SMS                         |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID` | ні          | Сповіщення команді в Telegram                                         |
| `SHOP_NAME`, `SHOP_PHONE`                      | ні          | Використовуються в текстах SMS                                        |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`      | для seed    | Перший адміністратор, якого створює `npm run db:seed`                 |
| `OBSERVE_APP_KEY`, `OBSERVE_APP_SECRET`        | ні          | Телеметрія NestJS Observe (`npx @nestjs/observe link`)                |
| `SHADOW_DATABASE_URL`                          | у розробці  | Тіньова база для `prisma migrate dev`                                 |

**`apps/web/.env.local`**

| Змінна                 | Обов'язкова | Опис                                                     |
| ---------------------- | ----------- | -------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL`  | так         | Публічна адреса API, напр. `https://api.example.com/api` |
| `NEXT_PUBLIC_SITE_URL` | так         | Адреса сайту для canonical, sitemap і Open Graph         |
| `API_URL`              | ні          | Внутрішня адреса API для серверних запитів, якщо інша    |
| `INTERNAL_API_SECRET`  | у продакшні | Те саме значення, що в API                               |
| `NEXT_PUBLIC_GA_ID`    | ні          | Ідентифікатор Google Analytics 4 (`G-XXXXXXXXXX`)        |

Секрети живуть лише в `.env`-файлах і налаштуваннях хостингу; у git потрапляє тільки `.env.example`.

## Команди

Запускаються з кореня репозиторію.

| Команда                        | Що робить                                                         |
| ------------------------------ | ----------------------------------------------------------------- |
| `npm run dev`                  | Сайт (:3000), API (:4000) і спільний пакет у режимі спостереження |
| `npm run build`                | Збирає shared, api і web                                          |
| `npm run lint`                 | ESLint (web) і oxlint (api)                                       |
| `npm test`                     | Unit-тести                                                        |
| `npm run test:e2e -w api`      | E2e-тести API на базі з `DATABASE_URL`                            |
| `npm run format`               | Prettier                                                          |
| `npm run db:start` / `db:stop` | Запустити / зупинити локальну базу                                |
| `npm run db:migrate`           | Створити й застосувати міграції (розробка)                        |
| `npm run db:seed`              | Тестові дані й перший адміністратор                               |
| `npm run db:studio`            | Prisma Studio                                                     |

## Тести

- **Unit-тести** (Vitest): розрахунок слотів з переходом на літній час, хелпери часу, нагадування, ліміти запитів, перевірка env і обробка збою SMS при вході.
- **E2e-тести** (Vitest + Supertest) піднімають увесь API на справжній базі: подвійний запис під одночасними запитами, exclusion constraint, посилання керування, вхід клієнта й повторне використання коду, права адміна й майстра, відмова гостям, відгуки.
- CI на кожен pull request і push у `main` застосовує міграції на чистому PostgreSQL, потім запускає lint, unit-тести, e2e-тести й збірку.

Перед комітом мають проходити `npm run lint`, `npm test` і `npm run build`.

## Огляд API

Усі маршрути з префіксом `/api`. Повна схема в Swagger на `/api/docs` (у продакшні вимкнено).

| Розділ             | Маршрути                                                                                                                                          | Доступ              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Каталог            | `GET /services`, `GET /barbers`, `GET /barbers/:slug`, `GET /availability`, `GET /reviews`                                                        | публічно            |
| Відгуки            | `POST /me/reviews`                                                                                                                                | клієнт, ліміт       |
| Вхід клієнта       | `POST /customer-auth/code`, `POST /customer-auth/verify`                                                                                          | публічно, ліміт     |
| Кабінет            | `GET/PATCH /me`, `GET/POST /me/bookings`, `GET /me/bookings/:id/availability`, `POST /me/bookings/:id/cancel`, `POST /me/bookings/:id/reschedule` | клієнт              |
| Посилання на запис | `GET /bookings/manage/:token`, `GET …/availability`, `POST …/cancel`, `POST …/reschedule`                                                         | секретний токен     |
| Вхід персоналу     | `POST /auth/login`, `GET /auth/me`, `POST /auth/password`                                                                                         | публічно / персонал |
| Адмінка            | `/admin/bookings`, `/admin/services`, `/admin/categories`, `/admin/barbers` (графік, вихідні, вхід), `/admin/reviews`                             | персонал, за роллю  |
| Стан               | `GET /health`                                                                                                                                     | публічно            |

## Деплой

**Рекомендовано:** сайт на Vercel, API на Render або Railway (Docker), база на Neon.

1. Створіть базу PostgreSQL і скопіюйте рядок підключення.
2. Задеплойте API з `apps/api/Dockerfile` (контекст збірки — корінь репозиторію) зі змінними вище й `NODE_ENV=production`.
3. Міграції окремим кроком релізу: `npx prisma migrate deploy` (в `apps/api`).
4. Задеплойте сайт з коренем `apps/web` і його змінними.
5. Перевірте `https://<api>/api/health`: і `database`, і `migrations` мають бути `up`.

**На власному сервері:** `docker compose up --build` піднімає PostgreSQL, крок міграцій, API й сайт. Потрібен `.env` поруч із `docker-compose.yml` з `POSTGRES_PASSWORD`, `AUTH_SECRET` і `INTERNAL_API_SECRET`.

## Чекліст перед запуском

- [ ] Справжні контакти й контент в `apps/web/src/config/site.ts` (телефон, адреса, Instagram, Telegram).
- [ ] Заданий `TURBOSMS_TOKEN` і зареєстроване ім'я відправника: без SMS клієнти не зможуть увійти й записатися.
- [ ] Надійні й різні `AUTH_SECRET` та `INTERNAL_API_SECRET`; той самий `INTERNAL_API_SECRET` на сайті.
- [ ] Надійний `SEED_ADMIN_PASSWORD`; демо-майстри, ціни й відгуки замінені в адмінці.
- [ ] `NEXT_PUBLIC_SITE_URL`, `WEB_ORIGIN` і `TRUST_PROXY` задані під справжній домен.
- [ ] Міграції застосовані, `/api/health` показує `up`.
- [ ] Більше одного інстансу API? Перенесіть сховище лімітів у Redis (зараз вони в пам'яті процесу).

## Типові проблеми

| Симптом                                            | Причина й рішення                                                                                        |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| «Онлайн-запис тимчасово недоступний» на `/booking` | Не працює API чи база або бракує міграцій. У розробці сторінка показує причину; перевірте `/api/health`. |
| `/api/health` показує `migrations: down`           | Виконайте `npm run db:migrate` (у продакшні `npx prisma migrate deploy`).                                |
| `Export … doesn't exist` з `@barbershop/shared`    | Застаріла збірка спільного пакета: `npm install` або `npm run build -w @barbershop/shared`.              |
| Дивні результати чи помилки 500 локально           | `prisma dev` обслуговує одне з'єднання: задайте `DATABASE_POOL_MAX=1`.                                   |
| «Забагато спроб» під час входу                     | Ліміт (5 входів за 15 хв, 3 коди за 10 хв). Зачекайте або локально перезапустіть API.                    |

## Домовленості

- Код і коміти англійською, інтерфейс українською (`lang="uk"`).
- Валідація вхідних даних описується один раз у `packages/shared` (Zod) і використовується в API (`@Body({ schema })`) і у формах сайту.
- Гроші в копійках (`priceCents`), час в UTC, робочі години у хвилинах від півночі.
- Кольори лише з токенів у `globals.css`; mobile-first, мінімальна ширина 360 px.
- API на ESM: відносні імпорти закінчуються на `.js`.

Правила проєкту для розробників і AI-асистентів — у [`CLAUDE.md`](CLAUDE.md).
