'use client';

import { ScissorsIcon, UserIcon } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { cn } from 'cn';
import { CustomerLogin } from './customer-login';
import { StaffLogin } from './staff-login';

const TABS = [
  { key: 'customer', label: 'Клієнт', hint: 'Мої записи', Icon: UserIcon },
  { key: 'staff', label: 'Команда', hint: 'Адміністратор або майстер', Icon: ScissorsIcon },
] as const;

export function LoginTabs() {
  const params = useSearchParams();
  const router = useRouter();
  const active = params.get('as') === 'staff' ? 'staff' : 'customer';
  const next = params.get('next') ?? undefined;

  const select = (key: string) => {
    const q = new URLSearchParams(params);
    if (key === 'staff') q.set('as', 'staff');
    else q.delete('as');
    q.delete('expired');
    router.replace(`/login${q.size ? `?${q}` : ''}`, { scroll: false });
  };

  return (
    <div className="grid gap-8">
      <div
        role="tablist"
        aria-label="Хто входить"
        className="bg-muted grid grid-cols-2 gap-1 rounded-2xl p-1"
      >
        {TABS.map(({ key, label, hint, Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`tab-${key}`}
            aria-selected={active === key}
            aria-controls={`panel-${key}`}
            onClick={() => select(key)}
            className={cn(
              'focus-visible:ring-ring/50 flex flex-col items-center gap-1 rounded-xl px-3 py-3 text-center transition-colors outline-none focus-visible:ring-3',
              active === key
                ? 'bg-background shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <span className="flex items-center gap-2 font-semibold">
              <Icon aria-hidden className="size-4" />
              {label}
            </span>
            <span className="text-xs">{hint}</span>
          </button>
        ))}
      </div>

      {active === 'customer' && next?.startsWith('/booking') && (
        <p role="status" className="bg-muted rounded-xl p-4 text-sm">
          Щоб записатися, увійдіть за номером телефону: це хвилина, без пароля. Після входу
          повернемо вас до запису.
        </p>
      )}

      {active === 'customer' && next?.startsWith('/reviews') && (
        <p role="status" className="bg-muted rounded-xl p-4 text-sm">
          Відгуки залишають наші клієнти: увійдіть за номером, з яким записувались. Після входу
          повернемо вас до відгуків.
        </p>
      )}

      {params.get('expired') && (
        <p role="status" className="text-muted-foreground text-sm">
          Сесія завершилась. Увійдіть знову.
        </p>
      )}

      <div role="tabpanel" id={`panel-${active}`} aria-labelledby={`tab-${active}`}>
        {active === 'staff' ? <StaffLogin /> : <CustomerLogin next={next} />}
      </div>
    </div>
  );
}
