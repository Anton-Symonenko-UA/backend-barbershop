'use client';

import type { AvailabilitySlot, BookingDetails, BookingStatus } from '@barbershop/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarPlusIcon, Loader2Icon } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { cn } from 'cn';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { site } from '@/config/site';
import { ApiError, errorMessage, request } from '@/lib/api';
import { track } from '@/lib/analytics';
import { formatDateTime } from '@/lib/format';
import { StepTitle } from './choice';
import { DatePicker, SlotPicker, useDays } from './slot-picker';

export const STATUS_TEXT: Record<BookingStatus, string> = {
  PENDING: 'Очікує підтвердження',
  CONFIRMED: 'Підтверджено',
  CANCELLED: 'Скасовано',
  COMPLETED: 'Візит відбувся',
  NO_SHOW: 'Візит пропущено',
};

export const isActive = (b: BookingDetails) => b.status === 'PENDING' || b.status === 'CONFIRMED';

/** Візит ще попереду: активний статус і час не минув (майстер міг не позначити минулий) */
export const isUpcoming = (b: BookingDetails, now = Date.now()) =>
  isActive(b) && new Date(b.endsAt).getTime() > now;

/** Статус для клієнта: минулий візит без позначки майстра не «очікує підтвердження» */
export const statusText = (b: BookingDetails) =>
  isActive(b) && !isUpcoming(b) ? 'Візит минув' : STATUS_TEXT[b.status];

function googleCalendarUrl(b: BookingDetails) {
  const fmt = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${b.service.name} · ${site.name}`,
    dates: `${fmt(b.startsAt)}/${fmt(b.endsAt)}`,
    details: `Майстер: ${b.barber.name}. Телефон: ${site.phone}`,
    location: `${site.city}, ${site.address}`,
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}

/**
 * Дії з активним записом: календар, перенесення, скасування.
 * `base` — адреса запису в API: за секретним посиланням або через проксі кабінету.
 */
export function BookingActions({
  booking,
  base,
  onChange,
}: {
  booking: BookingDetails;
  base: string;
  onChange: (b: BookingDetails) => void;
}) {
  const [rescheduling, setRescheduling] = useState(false);
  const cancel = useMutation({
    mutationFn: () => request<BookingDetails>(`${base}/cancel`, { method: 'POST' }),
    onSuccess: (b) => {
      track({ name: 'booking_cancelled', params: {} });
      toast.success('Запис скасовано');
      onChange(b);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!isUpcoming(booking)) return null;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap gap-3">
        <a
          href={googleCalendarUrl(booking)}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ variant: 'outline' }), 'h-11 rounded-full px-5')}
        >
          <CalendarPlusIcon aria-hidden className="size-4" />У календар
        </a>
        {booking.canChange && (
          <>
            <Button
              variant="outline"
              className="h-11 rounded-full px-5"
              aria-expanded={rescheduling}
              onClick={() => setRescheduling((v) => !v)}
            >
              Перенести
            </Button>
            <Dialog>
              <DialogTrigger
                render={<Button variant="destructive" className="h-11 rounded-full px-5" />}
              >
                Скасувати
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Скасувати запис?</DialogTitle>
                  <DialogDescription>
                    {booking.service.name}, {formatDateTime(booking.startsAt)}. Час звільниться для
                    інших клієнтів.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose render={<Button variant="outline" />}>Залишити</DialogClose>
                  <DialogClose
                    render={<Button variant="destructive" />}
                    onClick={() => cancel.mutate()}
                    disabled={cancel.isPending}
                  >
                    {cancel.isPending && (
                      <Loader2Icon aria-hidden className="size-4 animate-spin" />
                    )}
                    Так, скасувати
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </>
        )}
      </div>

      {!booking.canChange && (
        <p className="text-muted-foreground text-sm">
          До візиту менше двох годин, тому змінити запис онлайн уже не можна.{' '}
          <a href={site.phoneHref} className="text-foreground underline underline-offset-4">
            Зателефонуйте нам
          </a>
          .
        </p>
      )}

      {rescheduling && booking.canChange && (
        <Reschedule
          base={base}
          booking={booking}
          onDone={(b) => {
            setRescheduling(false);
            onChange(b);
          }}
        />
      )}
    </div>
  );
}

function Reschedule({
  base,
  booking,
  onDone,
}: {
  base: string;
  booking: BookingDetails;
  onDone: (b: BookingDetails) => void;
}) {
  const ids = useId();
  const queryClient = useQueryClient();
  const days = useDays();
  const [date, setDate] = useState(days[0]);
  const [slot, setSlot] = useState<AvailabilitySlot | null>(null);

  const move = useMutation({
    mutationFn: (startsAt: string) =>
      request<BookingDetails>(`${base}/reschedule`, {
        method: 'POST',
        body: JSON.stringify({ startsAt }),
      }),
    onSuccess: (b) => {
      track({ name: 'booking_rescheduled', params: {} });
      toast.success(`Перенесено на ${formatDateTime(b.startsAt)}`);
      void queryClient.invalidateQueries({ queryKey: ['availability'] });
      onDone(b);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) setSlot(null);
      void queryClient.invalidateQueries({ queryKey: ['availability'] });
      toast.error(errorMessage(e));
    },
  });

  return (
    <fieldset className="border-border grid gap-6 rounded-2xl border p-5 sm:p-8">
      <StepTitle n={1} id={`${ids}-date`}>
        Новий час у {booking.barber.name}
      </StepTitle>
      <DatePicker
        value={date}
        onChange={(d) => {
          setDate(d);
          setSlot(null);
        }}
        labelledBy={`${ids}-date`}
      />
      <SlotPicker
        serviceId={booking.service.id}
        date={date}
        barberId={booking.barber.id}
        availabilityBase={base}
        value={slot?.startsAt ?? null}
        onChange={setSlot}
        labelledBy={`${ids}-date`}
      />
      <Button
        className="h-12 justify-self-start rounded-full px-6"
        disabled={!slot || move.isPending}
        onClick={() => slot && move.mutate(slot.startsAt)}
      >
        {move.isPending && <Loader2Icon aria-hidden className="size-4 animate-spin" />}
        {slot ? `Перенести на ${formatDateTime(slot.startsAt)}` : 'Оберіть новий час'}
      </Button>
    </fieldset>
  );
}
