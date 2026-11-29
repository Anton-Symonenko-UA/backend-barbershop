import type { BookingDetails, CustomerProfile } from '@barbershop/shared';
import { LogOutIcon, PlusIcon } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { cn } from 'cn';
import { MyBookings } from '@/components/account/my-bookings';
import { NameForm } from '@/components/account/name-form';
import { PageContainer, PageShell } from '@/components/site/page-shell';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { logoutCustomer } from '@/lib/customer/actions';
import { customerApi } from '@/lib/customer/session';

export const metadata: Metadata = {
  title: 'Мої записи',
  robots: { index: false, follow: false },
};

export default function AccountPage() {
  return (
    <PageShell bookingBar={false}>
      <PageContainer className="max-w-4xl">
        <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
          <Account />
        </Suspense>
      </PageContainer>
    </PageShell>
  );
}

async function Account() {
  const [me, bookings] = await Promise.all([
    customerApi<CustomerProfile>('/me'),
    customerApi<BookingDetails[]>('/me/bookings'),
  ]);
  return (
    <div className="grid gap-12">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="eyebrow text-primary">Кабінет · {me.phone}</p>
          <h1 className="font-heading mt-4 text-[clamp(2.25rem,8vw,4.5rem)] leading-[0.95] font-black [overflow-wrap:anywhere] uppercase">
            {me.name ? `Привіт, ${me.name}` : 'Мої записи'}
          </h1>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/booking"
            className={cn(buttonVariants(), 'h-12 rounded-full px-6 font-semibold')}
          >
            <PlusIcon aria-hidden className="size-4" />
            Записатися
          </Link>
          <form action={logoutCustomer}>
            <Button type="submit" variant="ghost" className="h-12 rounded-full px-5">
              <LogOutIcon aria-hidden className="size-4" />
              Вийти
            </Button>
          </form>
        </div>
      </div>
      {!me.name && <NameForm />}
      <MyBookings initial={bookings} />
    </div>
  );
}
