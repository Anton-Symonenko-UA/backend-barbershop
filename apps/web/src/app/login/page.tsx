import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoginTabs } from '@/components/auth/login-tabs';
import { PageContainer, PageShell } from '@/components/site/page-shell';
import { Skeleton } from '@/components/ui/skeleton';

export const metadata: Metadata = {
  title: 'Вхід',
  description: 'Вхід у кабінет клієнта за кодом з SMS або в адмінку для команди.',
  robots: { index: false, follow: true },
};

export default function LoginPage() {
  return (
    <PageShell bookingBar={false}>
      <PageContainer className="max-w-md">
        <p className="eyebrow text-primary">Вхід</p>
        <h1 className="font-heading mt-4 text-[clamp(2.5rem,10vw,4rem)] leading-[0.92] font-black uppercase">
          Раді бачити
        </h1>
        <div className="mt-10">
          <Suspense fallback={<Skeleton className="h-72 rounded-2xl" />}>
            <LoginTabs />
          </Suspense>
        </div>
      </PageContainer>
    </PageShell>
  );
}
