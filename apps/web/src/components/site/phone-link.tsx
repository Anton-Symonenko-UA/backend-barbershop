'use client';

import { site } from '@/config/site';
import { track } from '@/lib/analytics';

/** Посилання на телефон, що рахує дзвінки в аналітиці: видно, звідки телефонують. */
export function PhoneLink({
  location,
  className,
  children,
}: {
  location: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <a
      href={site.phoneHref}
      onClick={() => track({ name: 'phone_click', params: { location } })}
      className={className}
    >
      {children ?? site.phone}
    </a>
  );
}
