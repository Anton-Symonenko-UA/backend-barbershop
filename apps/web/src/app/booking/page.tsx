import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { PhoneIcon } from 'lucide-react';
import { cn } from 'cn';
import { BookingWizard } from '@/components/booking/booking-wizard';
import { PageContainer, PageShell } from '@/components/site/page-shell';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { site } from '@/config/site';
import { getCustomerState } from '@/lib/customer/session';
import { getBookingCatalog } from '@/lib/data';

export const metadata: Metadata = {
  title: 'Онлайн-запис',
  description: `Оберіть послугу, майстра й вільний час у ${site.name}. Запис за хвилину, без дзвінків.`,
  alternates: { canonical: '/booking' },
};

export default function BookingPage({ searchParams }: PageProps<'/booking'>) {
  return (
    <PageShell bookingBar={false}>
      <PageContainer>
        <p className="eyebrow text-primary">Онлайн-запис</p>
        <h1 className="font-heading mt-4 text-[clamp(2.75rem,10vw,8rem)] leading-[0.9] font-black uppercase">
          Ваш час
        </h1>
        <p className="text-muted-foreground mt-6 max-w-lg text-pretty">
          Оберіть послугу й зручний час: найближчий вільний день ми знайдемо самі.
        </p>
        <div className="mt-16">
          <Suspense fallback={<WizardSkeleton />}>
            <Wizard searchParams={searchParams} />
          </Suspense>
        </div>
      </PageContainer>
    </PageShell>
  );
}

async function Wizard({ searchParams }: Pick<PageProps<'/booking'>, 'searchParams'>) {
  const sp = await searchParams;
  const [state, catalog] = await Promise.all([getCustomerState(), getBookingCatalog()]);

  // Без входу записатися не можна: на вхід і назад до запису з тими ж параметрами.
  // Proxy ловить повне завантаження, а це — переходи всередині сайту й прострочену сесію.
  if (state.status === 'guest') {
    const query = new URLSearchParams();
    for (const key of ['service', 'barber']) {
      const v = sp[key];
      if (typeof v === 'string') query.set(key, v);
    }
    const next = query.size ? `/booking?${query}` : '/booking';
    redirect(`/login?${new URLSearchParams({ next })}`);
  }

  // API не відповідає або в базі немає прайсу: записати не вийде, показуємо телефон
  if (state.status === 'unavailable' || !catalog.ok) {
    const reason = !catalog.ok ? catalog.reason : 'API не відповіло на перевірку сесії';
    return <BookingUnavailable reason={reason} />;
  }
  return (
    <BookingWizard
      services={catalog.services}
      barbers={catalog.barbers}
      customer={state.customer}
    />
  );
}

function BookingUnavailable({ reason }: { reason: string }) {
  return (
    <div className="bg-tan text-tan-foreground grid max-w-2xl gap-6 rounded-2xl p-8" role="status">
      <p className="font-heading text-2xl font-semibold">Онлайн-запис тимчасово недоступний</p>
      <p>Ми вже лагодимо. Запишіться, будь ласка, телефоном: відповідаємо одразу.</p>
      <a
        href={site.phoneHref}
        className={cn(
          buttonVariants(),
          'bg-tan-foreground text-tan hover:bg-tan-foreground/85 h-14 justify-self-start rounded-full px-7 text-base',
        )}
      >
        <PhoneIcon aria-hidden className="size-4" />
        {site.phone}
      </a>
      {/* Підказка для розробника: у продакшні відвідувачі її не бачать */}
      {process.env.NODE_ENV !== 'production' && (
        <p className="text-tan-muted border-tan-foreground/20 border-t pt-4 font-mono text-xs">
          Причина (видно лише в розробці): {reason}
        </p>
      )}
    </div>
  );
}

function WizardSkeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-12" aria-busy="true">
      <span className="sr-only">Завантажуємо форму запису…</span>
      <div className="grid gap-3 lg:col-span-8">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-20 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-2xl lg:col-span-4" />
    </div>
  );
}
