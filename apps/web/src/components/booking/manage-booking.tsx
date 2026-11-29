'use client';

import type { BookingDetails } from '@barbershop/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckIcon, PhoneIcon } from 'lucide-react';
import Link from 'next/link';
import { cn } from 'cn';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { site } from '@/config/site';
import { ApiError, errorMessage, request } from '@/lib/api';
import { PUBLIC_API_URL } from '@/lib/config';
import { formatDateTime, formatPrice } from '@/lib/format';
import { BookingActions, STATUS_TEXT, isActive } from './booking-actions';

export function ManageBooking({ token, isNew }: { token: string; isNew: boolean }) {
  const queryClient = useQueryClient();
  const base = `${PUBLIC_API_URL}/bookings/manage/${token}`;
  const key = ['booking', token];
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => request<BookingDetails>(base, { signal }),
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });

  if (query.isPending) {
    return (
      <div className="grid gap-4" aria-busy="true">
        <span className="sr-only">Завантажуємо запис…</span>
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="grid gap-6">
        <h1 className="font-heading text-3xl font-black uppercase sm:text-5xl">
          {notFound ? 'Запис не знайдено' : 'Не вдалося завантажити'}
        </h1>
        <p className="text-muted-foreground max-w-md">
          {notFound
            ? 'Посилання неповне або застаріле. Увійдіть у кабінет за номером телефону, там усі ваші записи.'
            : errorMessage(query.error)}
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/login" className={cn(buttonVariants(), 'h-12 rounded-full px-6')}>
            Мої записи
          </Link>
          <Link
            href="/booking"
            className={cn(buttonVariants({ variant: 'outline' }), 'h-12 rounded-full px-6')}
          >
            Новий запис
          </Link>
        </div>
      </div>
    );
  }

  const b = query.data;
  const active = isActive(b);

  return (
    <div className="grid gap-10">
      <div>
        {isNew && active ? (
          <p className="eyebrow text-primary flex items-center gap-2" role="status">
            <CheckIcon aria-hidden className="size-4" /> Ви записані
          </p>
        ) : (
          <p className="eyebrow text-muted-foreground">{STATUS_TEXT[b.status]}</p>
        )}
        <h1 className="font-heading mt-4 text-[clamp(2.25rem,8vw,5rem)] leading-[0.95] font-black [overflow-wrap:anywhere] uppercase">
          {active ? `До зустрічі, ${b.customerName}` : STATUS_TEXT[b.status]}
        </h1>
      </div>

      <BookingSummary booking={b} />

      {isNew && active && (
        <p className="text-muted-foreground max-w-xl text-sm">
          Посилання на цю сторінку прийде в SMS. Або{' '}
          <Link href="/login" className="text-foreground underline underline-offset-4">
            увійдіть за номером телефону
          </Link>
          : у кабінеті видно всі ваші записи.
        </p>
      )}

      <BookingActions
        booking={b}
        base={base}
        onChange={(next) => queryClient.setQueryData(key, next)}
      />

      {!active && (
        <div className="flex flex-wrap gap-3">
          <Link href="/booking" className={cn(buttonVariants(), 'h-12 rounded-full px-6')}>
            Записатися знову
          </Link>
          <a
            href={site.phoneHref}
            className={cn(buttonVariants({ variant: 'outline' }), 'h-12 rounded-full px-6')}
          >
            <PhoneIcon aria-hidden className="size-4" />
            {site.phone}
          </a>
        </div>
      )}
    </div>
  );
}

export function BookingSummary({ booking: b }: { booking: BookingDetails }) {
  return (
    <dl className="bg-paper text-paper-foreground grid gap-5 rounded-2xl p-6 sm:grid-cols-2 sm:p-8">
      <Item label="Коли" value={formatDateTime(b.startsAt)} strong />
      <Item label="Майстер" value={b.barber.name} />
      <Item label="Послуга" value={b.service.name} />
      <Item label="Вартість" value={`${formatPrice(b.priceCents)}, оплата на місці`} />
      <Item label="Адреса" value={`${site.city}, ${site.address}`} />
      <Item label="Статус" value={STATUS_TEXT[b.status]} />
    </dl>
  );
}

function Item({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="border-paper-foreground/15 grid gap-1 border-b pb-4">
      <dt className="eyebrow text-paper-muted">{label}</dt>
      <dd
        className={cn(
          strong ? 'font-heading text-xl font-semibold first-letter:uppercase' : 'font-medium',
        )}
      >
        {value}
      </dd>
    </div>
  );
}
