import Link from 'next/link';
import { Reveal } from '@/components/site/reveal';
import { ReviewCard, Stars } from '@/components/site/review-card';
import { ReviewsMarquee } from '@/components/site/reviews-marquee';
import { getReviews } from '@/lib/data';

export async function Reviews() {
  const { items, average, count } = await getReviews();
  if (items.length === 0) return null;

  return (
    <section id="reviews" aria-labelledby="reviews-title" className="py-24 sm:py-36">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-8">
        <Reveal className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="eyebrow text-primary">Відгуки</p>
            <h2
              id="reviews-title"
              className="font-heading mt-4 text-[clamp(2.5rem,7vw,5.5rem)] leading-[0.92] font-black uppercase"
            >
              Що кажуть <br className="hidden sm:block" />
              гості
            </h2>
          </div>
          {average !== null && (
            <div className="flex items-center gap-4">
              <span className="font-heading text-5xl font-black tabular-nums">
                {average.toLocaleString('uk-UA')}
              </span>
              <span className="grid gap-1">
                <Stars rating={Math.round(average)} />
                <span className="text-muted-foreground text-sm">{count} відгуків на сайті</span>
              </span>
            </div>
          )}
        </Reveal>

        {items.length >= 3 ? (
          <ReviewsMarquee items={items} />
        ) : (
          // Одному-двом відгукам стрічка ні до чого
          <ul className="mt-16 grid gap-10 md:grid-cols-3">
            {items.map((r) => (
              <li key={r.id}>
                <ReviewCard review={r} />
              </li>
            ))}
          </ul>
        )}
        <Link
          href="/reviews"
          className="border-foreground/30 hover:border-foreground mt-12 inline-flex border-b pb-1 text-sm transition-colors"
        >
          Усі відгуки й залишити свій
        </Link>
      </div>
    </section>
  );
}
