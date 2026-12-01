'use client';

import type { PublicReview } from '@barbershop/shared';
import { PauseIcon, PlayIcon } from 'lucide-react';
import { useState } from 'react';
import { cn } from 'cn';
import { ReviewCard } from '@/components/site/review-card';

/**
 * Безкінечна стрічка відгуків: список подвоєний і зсувається на половину ширини по колу.
 * Зупиняється під курсором, у фокусі й кнопкою «Пауза» (WCAG 2.2.2: рух довший за 5 с
 * має вимикатися). З reduced motion стрічка стоїть, а відгуки гортаються вручну.
 */
export function ReviewsMarquee({ items }: { items: PublicReview[] }) {
  const [paused, setPaused] = useState(false);
  // ~7 с на відгук: читається спокійно, незалежно від кількості
  const duration = `${Math.max(items.length, 3) * 7}s`;

  return (
    <div className="mt-16">
      <div
        role="region"
        aria-label="Відгуки гостей"
        className={cn(
          'group relative overflow-hidden',
          '[mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)]',
          'motion-reduce:overflow-x-auto motion-reduce:[mask-image:none]',
        )}
      >
        <ul
          className={cn(
            'animate-marquee flex w-max motion-reduce:animate-none',
            'group-focus-within:[animation-play-state:paused] group-hover:[animation-play-state:paused]',
            paused && '[animation-play-state:paused]',
          )}
          style={{ '--marquee-duration': duration } as React.CSSProperties}
        >
          {[0, 1].map((copy) =>
            items.map((r) => (
              <li
                key={`${copy}-${r.id}`}
                // Друга копія лише для безшовного кола: скрінрідерам і клавіатурі не потрібна
                aria-hidden={copy === 1 || undefined}
                inert={copy === 1 || undefined}
                className={cn(
                  'w-[min(84vw,26rem)] shrink-0 pr-6',
                  copy === 1 && 'motion-reduce:hidden',
                )}
              >
                <ReviewCard review={r} />
              </li>
            )),
          )}
        </ul>
      </div>
      <button
        type="button"
        onClick={() => setPaused((p) => !p)}
        aria-pressed={paused}
        className="text-muted-foreground hover:text-foreground mt-6 inline-flex items-center gap-2 text-sm motion-reduce:hidden"
      >
        {paused ? (
          <PlayIcon aria-hidden className="size-4" />
        ) : (
          <PauseIcon aria-hidden className="size-4" />
        )}
        {paused ? 'Відтворити стрічку' : 'Пауза'}
      </button>
    </div>
  );
}
