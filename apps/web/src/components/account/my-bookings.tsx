'use client';

import type { BookingDetails } from '@barbershop/shared';
import { useState } from 'react';
import { BookingActions, isUpcoming, statusText } from '@/components/booking/booking-actions';
import { formatDateTime, formatPrice } from '@/lib/format';

/** Записи клієнта: майбутні картками з діями, минулі коротким списком. */
export function MyBookings({ initial }: { initial: BookingDetails[] }) {
  const [bookings, setBookings] = useState(initial);
  const replace = (b: BookingDetails) =>
    setBookings((list) => list.map((x) => (x.id === b.id ? b : x)));

  // Минулі візити без позначки майстра теж в історії, а не серед майбутніх
  const upcoming = bookings.filter((b) => isUpcoming(b));
  const history = bookings.filter((b) => !isUpcoming(b));

  return (
    <div className="grid gap-16">
      <section aria-labelledby="upcoming">
        <h2 id="upcoming" className="eyebrow text-muted-foreground mb-6">
          Майбутні візити
        </h2>
        {upcoming.length === 0 ? (
          <p className="text-muted-foreground">Запланованих візитів немає.</p>
        ) : (
          <ul className="grid gap-6">
            {upcoming.map((b) => (
              <li key={b.id} className="border-border grid gap-6 rounded-2xl border p-5 sm:p-8">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <p className="font-heading text-2xl font-semibold first-letter:uppercase">
                    {formatDateTime(b.startsAt)}
                  </p>
                  <span className="eyebrow text-primary">{statusText(b)}</span>
                </div>
                <p className="text-muted-foreground">
                  {b.service.name} · {b.barber.name} · {formatPrice(b.priceCents)}
                </p>
                <BookingActions
                  booking={b}
                  base={`/account/api/bookings/${b.id}`}
                  onChange={replace}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {history.length > 0 && (
        <section aria-labelledby="history">
          <h2 id="history" className="eyebrow text-muted-foreground mb-4">
            Історія
          </h2>
          <ul className="divide-border border-border divide-y border-y">
            {history.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-baseline justify-between gap-2 py-4 text-sm"
              >
                <span>
                  <span className="font-medium first-letter:uppercase">
                    {formatDateTime(b.startsAt)}
                  </span>
                  <span className="text-muted-foreground">
                    {' '}
                    · {b.service.name} · {b.barber.name}
                  </span>
                </span>
                <span className="text-muted-foreground">{statusText(b)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
