'use client';

import {
  bookingCreateSchema,
  type AvailabilitySlot,
  type BookingCreated,
  type CustomerProfile,
  type PublicBarber,
  type PublicService,
} from '@barbershop/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRightIcon, Loader2Icon, PhoneIcon } from 'lucide-react';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { site } from '@/config/site';
import { ApiError, errorMessage, request } from '@/lib/api';
import { track } from '@/lib/analytics';
import { formatDateTime, formatPrice } from '@/lib/format';
import { groupByCategory } from '@/lib/group';
import { Choice } from './choice';
import { DatePicker, SlotPicker, availabilityQuery, useDays } from './slot-picker';

const ANY = 'any';

// Телефон береться з сесії (вхід за SMS-кодом), тож у формі лише ім’я й побажання
const contactSchema = bookingCreateSchema.pick({
  customerName: true,
  comment: true,
  website: true,
});
// Якщо імені ще немає в профілі, воно обов’язкове
const contactSchemaWithName = contactSchema.required({ customerName: true });
type Contact = z.infer<typeof contactSchema>;

/**
 * Запис у кілька кліків: кроки відкриваються по черзі, обрані згортаються в один рядок,
 * майстер за замовчуванням «будь-хто», найближчий вільний день обирається сам.
 */
export function BookingWizard({
  services,
  barbers,
  customer,
}: {
  services: PublicService[];
  barbers: PublicBarber[];
  /** Запис лише для тих, хто увійшов: сторінка /booking сама веде гостя на вхід */
  customer: CustomerProfile;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const ids = useId();
  const days = useDays();

  const [serviceId, setServiceId] = useState<string | null>(
    () => services.find((s) => s.slug === params.get('service'))?.id ?? null,
  );
  const [barberId, setBarberId] = useState<string>(
    () => barbers.find((b) => b.slug === params.get('barber'))?.id ?? ANY,
  );
  const [date, setDate] = useState<string>(days[0]);
  const [slot, setSlot] = useState<AvailabilitySlot | null>(null);

  // Які згорнуті кроки користувач розгорнув, щоб змінити
  const [editService, setEditService] = useState(false);
  const [editBarber, setEditBarber] = useState(false);
  const knownContact = Boolean(customer.name);
  const [editContact, setEditContact] = useState(!knownContact);

  const datePicked = useRef(false);
  const contactsRef = useRef<HTMLElement>(null);

  useEffect(() => {
    track({
      name: 'booking_start',
      params: { source: params.get('service') ? 'service' : 'direct' },
    });
    // Лише при першому відкритті
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Найближчий день, де є вільний час: щоб не перебирати дні вручну.
  // searchKey описує поточний вибір; пошук завершено, коли foundFor з ним збігся.
  const searchKey = serviceId ? `${serviceId}|${barberId}` : null;
  const [foundFor, setFoundFor] = useState<string | null>(null);
  const searching = searchKey !== null && foundFor !== searchKey;

  useEffect(() => {
    if (!serviceId || !searchKey) return;
    datePicked.current = false;
    let cancelled = false;
    void (async () => {
      const barber = barberId === ANY ? undefined : barberId;
      for (const d of days) {
        const data = await queryClient
          .fetchQuery(availabilityQuery(serviceId, d, barber))
          .catch(() => null);
        if (cancelled || datePicked.current) return;
        if (data && data.slots.length > 0) {
          setDate(d);
          break;
        }
      }
      if (!cancelled) setFoundFor(searchKey);
    })();
    return () => {
      cancelled = true;
    };
  }, [serviceId, barberId, searchKey, days, queryClient]);

  const service = services.find((s) => s.id === serviceId) ?? null;
  const available = barbers.filter((b) => !serviceId || b.serviceIds.includes(serviceId));
  const chosenBarber = barbers.find((b) => b.id === barberId) ?? null;
  // «Будь-хто»: майстра для слоту обрано випадково серед вільних (див. chooseSlot),
  // щоб записи не збирались у першого за порядком
  const [anyBarberId, setAnyBarberId] = useState<string | null>(null);
  const slotBarber = slot
    ? barbers.find((b) => b.id === (chosenBarber?.id ?? anyBarberId ?? slot.barberIds[0]))
    : null;

  const form = useForm<Contact>({
    resolver: zodResolver(knownContact ? contactSchema : contactSchemaWithName),
    defaultValues: {
      customerName: customer.name || undefined,
      comment: '',
      website: '',
    },
  });

  const submit = useMutation({
    mutationFn: (contact: Contact) =>
      // Через сайт: токен клієнта в httpOnly-cookie, браузер його не бачить
      request<BookingCreated>('/account/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          ...contact,
          customerName: contact.customerName || undefined,
          comment: contact.comment || undefined,
          serviceId,
          barberId: slotBarber?.id,
          startsAt: slot?.startsAt,
        }),
      }),
    onSuccess: (booking) => {
      track({
        name: 'booking_submitted',
        params: {
          service: booking.service.name,
          barber: booking.barber.name,
          value: booking.priceCents / 100,
          currency: 'UAH',
        },
      });
      router.push(`/booking/${booking.manageToken}?new=1`);
    },
    onError: (error) => {
      track({
        name: 'booking_failed',
        params: { reason: error instanceof ApiError ? String(error.status) : 'network' },
      });
      if (error instanceof ApiError && error.status === 401) {
        // Сесія закінчилась: на вхід і назад до запису
        router.push(`/login?${new URLSearchParams({ next: '/booking', expired: '1' })}`);
        return;
      }
      if (error instanceof ApiError && error.status === 409) {
        toast.error('Цей час щойно зайняли. Оберіть, будь ласка, інший.');
        setSlot(null);
        void queryClient.invalidateQueries({ queryKey: ['availability'] });
        return;
      }
      toast.error(errorMessage(error));
    },
  });

  const onSubmit = form.handleSubmit(
    (v) => submit.mutate(v),
    () => setEditContact(true),
  );

  const chooseService = (id: string) => {
    setServiceId(id);
    setSlot(null);
    setEditService(false);
    if (barberId !== ANY && !barbers.find((b) => b.id === barberId)?.serviceIds.includes(id)) {
      setBarberId(ANY);
    }
    track({ name: 'booking_step', params: { step: 'service' } });
  };

  const chooseBarber = (id: string) => {
    setBarberId(id);
    setSlot(null);
    setEditBarber(false);
    track({ name: 'booking_step', params: { step: 'barber' } });
  };

  const chooseSlot = (s: AvailabilitySlot) => {
    setSlot(s);
    setAnyBarberId(s.barberIds[Math.floor(Math.random() * s.barberIds.length)] ?? null);
    track({ name: 'booking_step', params: { step: 'slot' } });
    requestAnimationFrame(() =>
      contactsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
    );
  };

  const serviceOpen = !service || editService;
  const ready = Boolean(slot) && !submit.isPending;
  const buttonLabel = submit.isPending
    ? 'Записуємо…'
    : !service
      ? 'Оберіть послугу'
      : !slot
        ? 'Оберіть час'
        : 'Записатися';

  return (
    <div className="grid gap-10 pb-28 lg:grid-cols-12 lg:pb-0">
      <div className="grid content-start gap-4 lg:col-span-8">
        {/* 1. Послуга */}
        <Step
          n={1}
          id={`${ids}-service`}
          title="Послуга"
          open={serviceOpen}
          summary={
            service &&
            `${service.name} · ${formatPrice(service.priceCents)} · ${service.durationMin} хв`
          }
          onEdit={() => setEditService(true)}
        >
          <div className="grid gap-6">
            {groupByCategory(services).map(([category, items]) => (
              <div key={category} role="radiogroup" aria-label={category}>
                <p className="eyebrow text-muted-foreground mb-3">{category}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {items.map((s) => (
                    <Choice
                      key={s.id}
                      name="service"
                      value={s.id}
                      checked={serviceId === s.id}
                      onChange={chooseService}
                      className="flex-col gap-1"
                    >
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="font-semibold">{s.name}</span>
                        <span className="font-heading shrink-0 font-semibold tabular-nums">
                          {formatPrice(s.priceCents)}
                        </span>
                      </span>
                      <span className="text-muted-foreground text-sm">{s.durationMin} хв</span>
                    </Choice>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Step>

        {service && (
          <>
            {/* 2. Майстер: за замовчуванням будь-хто, згорнуто */}
            <Step
              n={2}
              id={`${ids}-barber`}
              title="Майстер"
              open={editBarber}
              summary={chosenBarber ? chosenBarber.name : 'Будь-хто вільний'}
              hint={chosenBarber ? undefined : 'Так більше вільного часу'}
              onEdit={() => setEditBarber(true)}
            >
              <div
                role="radiogroup"
                aria-labelledby={`${ids}-barber`}
                className="grid gap-2 sm:grid-cols-2"
              >
                <Choice
                  name="barber"
                  value={ANY}
                  checked={barberId === ANY}
                  onChange={chooseBarber}
                  className="items-center gap-4"
                >
                  <span className="bg-muted text-primary font-heading flex size-12 shrink-0 items-center justify-center rounded-full text-lg">
                    ∗
                  </span>
                  <span>
                    <span className="block font-semibold">Будь-хто вільний</span>
                    <span className="text-muted-foreground text-sm">Більше вільного часу</span>
                  </span>
                </Choice>
                {available.map((b) => (
                  <Choice
                    key={b.id}
                    name="barber"
                    value={b.id}
                    checked={barberId === b.id}
                    onChange={chooseBarber}
                    className="items-center gap-4"
                  >
                    {b.photoUrl ? (
                      <Image
                        src={b.photoUrl}
                        alt=""
                        width={48}
                        height={48}
                        className="size-12 shrink-0 rounded-full object-cover grayscale"
                      />
                    ) : (
                      <span className="bg-muted size-12 shrink-0 rounded-full" />
                    )}
                    <span>
                      <span className="block font-semibold">{b.name}</span>
                      <span className="text-muted-foreground text-sm">
                        {b.title ?? b.specialty}
                      </span>
                    </span>
                  </Choice>
                ))}
              </div>
            </Step>

            {/* 3. Дата й час */}
            <Step n={3} id={`${ids}-date`} title="Дата й час" open>
              <div className="grid gap-5">
                <DatePicker
                  value={date}
                  labelledBy={`${ids}-date`}
                  onChange={(d) => {
                    datePicked.current = true;
                    setFoundFor(searchKey);
                    setDate(d);
                    setSlot(null);
                    track({ name: 'booking_step', params: { step: 'date' } });
                  }}
                />
                {searching ? (
                  <p
                    className="text-muted-foreground flex items-center gap-2 text-sm"
                    aria-live="polite"
                  >
                    <Loader2Icon aria-hidden className="size-4 animate-spin" />
                    Шукаємо найближчий вільний час…
                  </p>
                ) : (
                  <SlotPicker
                    serviceId={service.id}
                    date={date}
                    barberId={barberId === ANY ? undefined : barberId}
                    value={slot?.startsAt ?? null}
                    onChange={chooseSlot}
                    labelledBy={`${ids}-date`}
                  />
                )}
              </div>
            </Step>
          </>
        )}

        {/* 4. Контакти: з’являються після вибору часу */}
        <section
          ref={contactsRef}
          aria-labelledby={`${ids}-contacts`}
          className={cn(
            'border-border scroll-mt-24 rounded-2xl border p-5 sm:p-6',
            !slot && 'hidden',
          )}
        >
          <StepHeader
            n={4}
            id={`${ids}-contacts`}
            title="Ваші контакти"
            onEdit={!editContact ? () => setEditContact(true) : undefined}
          />
          {!editContact && (
            <p className="mt-2 font-semibold">
              {customer.name}, <span className="tabular-nums">{customer.phone}</span>
            </p>
          )}
          <form
            id="booking-form"
            noValidate
            onSubmit={onSubmit}
            className={cn('mt-5 grid gap-4 sm:grid-cols-2', !editContact && 'hidden')}
          >
            <Field
              label="Ім’я"
              error={form.formState.errors.customerName?.message}
              id={`${ids}-name`}
            >
              <Input
                id={`${ids}-name`}
                autoComplete="name"
                className="h-12 rounded-xl px-4"
                aria-invalid={Boolean(form.formState.errors.customerName)}
                aria-describedby={`${ids}-name-error`}
                {...form.register('customerName')}
              />
            </Field>
            <div className="grid gap-2">
              <span className="text-sm font-medium">Телефон</span>
              <p className="border-border text-muted-foreground flex h-12 items-center rounded-xl border px-4 tabular-nums">
                {customer.phone}
              </p>
              <p className="text-muted-foreground text-xs">Номер, з яким ви увійшли</p>
            </div>
            <Field
              label="Побажання (необов’язково)"
              error={form.formState.errors.comment?.message}
              id={`${ids}-comment`}
              className="sm:col-span-2"
            >
              <Textarea
                id={`${ids}-comment`}
                rows={2}
                className="rounded-xl px-4 py-3"
                placeholder="Наприклад: хочу зберегти довжину зверху"
                aria-describedby={`${ids}-comment-error`}
                {...form.register('comment')}
              />
            </Field>
            {/* Пастка для ботів: прихована від людей і скрінрідерів */}
            <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
              <input tabIndex={-1} autoComplete="off" {...form.register('website')} />
            </div>
          </form>
        </section>
      </div>

      {/* Десктоп: підсумок збоку */}
      <aside aria-label="Ваш запис" className="hidden lg:col-span-4 lg:block">
        <div className="bg-tan text-tan-foreground sticky top-24 grid gap-6 rounded-2xl p-6">
          <p className="eyebrow text-tan-muted">Ваш запис</p>
          <dl className="grid gap-4">
            <Summary label="Послуга" value={service?.name} />
            <Summary
              label="Майстер"
              value={
                slotBarber?.name ?? chosenBarber?.name ?? (service ? 'Будь-хто вільний' : undefined)
              }
            />
            <Summary label="Час" value={slot ? formatDateTime(slot.startsAt) : undefined} />
            <Summary
              label="Вартість"
              value={service ? formatPrice(service.priceCents) : undefined}
            />
          </dl>
          <Button
            type="submit"
            form="booking-form"
            disabled={!ready}
            className="bg-tan-foreground text-tan hover:bg-tan-foreground/85 h-14 rounded-full text-base font-semibold"
          >
            {submit.isPending ? (
              <Loader2Icon aria-hidden className="size-4 animate-spin" />
            ) : (
              <ArrowRightIcon aria-hidden className="size-4" />
            )}
            {buttonLabel}
          </Button>
          <p className="text-tan-muted text-sm">
            Оплата в барбершопі. Змінити чи скасувати запис можна онлайн.
          </p>
          <a
            href={site.phoneHref}
            onClick={() => track({ name: 'phone_click', params: { location: 'booking' } })}
            className="inline-flex items-center gap-2 text-sm underline-offset-4 hover:underline"
          >
            <PhoneIcon aria-hidden className="size-4" />
            Або зателефонуйте: <span className="tabular-nums">{site.phone}</span>
          </a>
        </div>
      </aside>

      {/* Мобільний: кнопка завжди під пальцем, з коротким підсумком */}
      {service && (
        <div className="border-border bg-background/95 fixed inset-x-0 bottom-0 z-40 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden">
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <p className="min-w-0 flex-1 text-sm leading-tight">
              <span className="block truncate font-semibold">{service.name}</span>
              <span className="text-muted-foreground block truncate">
                {slot ? formatDateTime(slot.startsAt) : 'Оберіть час'} ·{' '}
                {formatPrice(service.priceCents)}
              </span>
            </p>
            <Button
              type="submit"
              form="booking-form"
              disabled={!ready}
              className="h-12 shrink-0 rounded-full px-6 text-base font-semibold"
            >
              {submit.isPending && <Loader2Icon aria-hidden className="size-4 animate-spin" />}
              {buttonLabel}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function StepHeader({
  n,
  id,
  title,
  onEdit,
}: {
  n: number;
  id: string;
  title: string;
  onEdit?: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <h2 id={id} className="flex items-baseline gap-3">
        <span className="eyebrow text-primary tabular-nums">0{n}</span>
        <span className="font-heading text-lg font-semibold sm:text-xl">{title}</span>
      </h2>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="text-primary text-sm font-medium underline-offset-4 hover:underline"
        >
          Змінити
        </button>
      )}
    </div>
  );
}

function Step({
  n,
  id,
  title,
  open,
  summary,
  hint,
  onEdit,
  children,
}: {
  n: number;
  id: string;
  title: string;
  open: boolean;
  summary?: string | null;
  hint?: string;
  onEdit?: () => void;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="border-border rounded-2xl border p-5 sm:p-6">
      <StepHeader n={n} id={id} title={title} onEdit={!open ? onEdit : undefined} />
      {!open && summary && (
        <p className="mt-2">
          <span className="font-semibold">{summary}</span>
          {hint && <span className="text-muted-foreground text-sm"> · {hint}</span>}
        </p>
      )}
      {open && <div className="mt-5">{children}</div>}
    </section>
  );
}

function Summary({ label, value }: { label: string; value?: string }) {
  return (
    <div className="border-tan-foreground/20 grid gap-1 border-b pb-3">
      <dt className="eyebrow text-tan-muted">{label}</dt>
      <dd className={cn('font-semibold', !value && 'text-tan-muted font-normal')}>
        {value ?? '—'}
      </dd>
    </div>
  );
}

function Field({
  label,
  error,
  id,
  className,
  children,
}: {
  label: string;
  error?: string;
  id: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('grid gap-2', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      <p
        id={`${id}-error`}
        role={error ? 'alert' : undefined}
        className="text-destructive min-h-5 text-sm"
      >
        {error}
      </p>
    </div>
  );
}
