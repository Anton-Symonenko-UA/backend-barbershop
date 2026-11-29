import { Suspense } from 'react';
import { About } from '@/components/site/about';
import { Approach } from '@/components/site/approach';
import { Booking } from '@/components/site/booking';
import { Hero } from '@/components/site/hero';
import { JsonLd } from '@/components/site/json-ld';
import { PageShell } from '@/components/site/page-shell';
import { Reviews } from '@/components/site/reviews';
import { SectionFallback } from '@/components/site/section-fallback';
import { Services } from '@/components/site/services';
import { Team } from '@/components/site/team';
import { Walkthrough } from '@/components/site/walkthrough';
import { getReviews } from '@/lib/data';
import { barberShopJsonLd } from '@/lib/json-ld';

// Розділи з даними з API загорнуті в Suspense: решта сторінки рендериться одразу,
// навіть якщо API відповідає повільно
export default function Home() {
  return (
    <PageShell>
      <Hero />
      <Walkthrough />
      <About />
      <Approach />
      <Suspense fallback={<SectionFallback className="bg-paper min-h-[80vh]" />}>
        <Services />
      </Suspense>
      <Suspense fallback={<SectionFallback />}>
        <Team />
      </Suspense>
      <Suspense fallback={null}>
        <Reviews />
      </Suspense>
      <Booking />
      <Suspense fallback={null}>
        <ShopJsonLd />
      </Suspense>
    </PageShell>
  );
}

async function ShopJsonLd() {
  return <JsonLd data={barberShopJsonLd(await getReviews())} />;
}
