import type { Metadata } from 'next';
import type { PublicBarber } from '@barbershop/shared';
import Link from 'next/link';
import { Suspense } from 'react';
import { cn } from 'cn';
import { JsonLd } from '@/components/site/json-ld';
import { PageContainer, PageShell } from '@/components/site/page-shell';
import { ReviewForm } from '@/components/site/review-form';
import { ReviewCard, Stars } from '@/components/site/review-card';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { site } from '@/config/site';
import { getCustomerState } from '@/lib/customer/session';
import { getBarbers, getReviews } from '@/lib/data';
import { barberShopJsonLd } from '@/lib/json-ld';

export const metadata: Metadata = {
  title: 'Відгуки',
  description: `Відгуки гостей барбершопу ${site.name} на Подолі. Поділіться враженнями після візиту.`,
  alternates: { canonical: '/reviews' },
};

export default function ReviewsPage() {
  return (
    <Suspense
      fallback={
        <PageShell>
          <PageContainer>
            <Skeleton className="h-96 rounded-2xl" />
          </PageContainer>
        </PageShell>
      }
    >
      <Content />
    </Suspense>
  );
}

async function Content() {
  const [reviews, barbers] = await Promise.all([getReviews(), getBarbers()]);
  return (
    <PageShell>
      <PageContainer>
        <p className="eyebrow text-primary">Відгуки</p>
        <h1 className="font-heading mt-4 text-[clamp(2.75rem,10vw,8rem)] leading-[0.9] font-black uppercase">
          Слово гостям
        </h1>
        {reviews.average !== null && (
          <p className="mt-8 flex items-center gap-3">
            <Stars rating={Math.round(reviews.average)} className="size-5" />
            <span className="tabular-nums">
              {reviews.average.toLocaleString('uk-UA')} з 5, {reviews.count} відгуків
            </span>
          </p>
        )}
        <div className="mt-16 grid gap-16 lg:grid-cols-12">
          <ul className="grid gap-10 lg:col-span-7">
            {reviews.items.map((r) => (
              <li key={r.id}>
                <ReviewCard review={r} />
              </li>
            ))}
            {reviews.items.length === 0 && (
              <li className="text-muted-foreground">Поки що відгуків немає. Станьте першим!</li>
            )}
          </ul>
          <section aria-labelledby="leave-review" className="lg:col-span-5">
            <h2 id="leave-review" className="font-heading mb-6 text-2xl font-semibold">
              Залишити відгук
            </h2>
            <Suspense fallback={<Skeleton className="h-80 rounded-2xl" />}>
              <ReviewFormSlot barbers={barbers} />
            </Suspense>
          </section>
        </div>
      </PageContainer>
      <JsonLd data={barberShopJsonLd(reviews)} />
    </PageShell>
  );
}

// Сесію читаємо лише тут: список відгуків лишається статичним і кешованим
async function ReviewFormSlot({ barbers }: { barbers: PublicBarber[] }) {
  const state = await getCustomerState();
  if (state.status === 'signed-in')
    return <ReviewForm barbers={barbers} customer={state.customer} />;
  return (
    <div className="bg-paper text-paper-foreground grid gap-4 rounded-2xl p-6 sm:p-8">
      <p className="font-heading text-xl font-semibold">Відгуки залишають наші клієнти</p>
      <p className="text-paper-muted">
        {state.status === 'unavailable'
          ? 'Зараз не вдається перевірити вхід. Спробуйте за хвилину.'
          : 'Увійдіть за номером телефону, з яким записувались: це хвилина, без пароля.'}
      </p>
      {state.status === 'guest' && (
        <Link
          href="/login?next=/reviews"
          className={cn(
            buttonVariants(),
            'bg-paper-foreground text-paper hover:bg-paper-foreground/85 h-12 justify-self-start rounded-full px-7',
          )}
        >
          Увійти, щоб залишити відгук
        </Link>
      )}
    </div>
  );
}
