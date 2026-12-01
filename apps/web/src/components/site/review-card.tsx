import { StarIcon } from 'lucide-react';
import type { PublicReview } from '@barbershop/shared';

export function Stars({ rating, className = 'size-4' }: { rating: number; className?: string }) {
  return (
    <span className="text-primary inline-flex gap-0.5" role="img" aria-label={`${rating} з 5`}>
      {Array.from({ length: 5 }, (_, i) => (
        <StarIcon
          key={i}
          aria-hidden
          className={`${className} ${i < rating ? 'fill-current' : 'opacity-30'}`}
        />
      ))}
    </span>
  );
}

const dateFmt = new Intl.DateTimeFormat('uk-UA', {
  timeZone: 'Europe/Kyiv',
  month: 'long',
  year: 'numeric',
});

export function ReviewCard({ review }: { review: PublicReview }) {
  return (
    <figure className="border-border flex h-full flex-col gap-5 border-t pt-6">
      <Stars rating={review.rating} />
      <blockquote className="text-lg leading-relaxed text-pretty">«{review.text}»</blockquote>
      <figcaption className="text-muted-foreground mt-auto text-sm">
        <span className="text-foreground font-semibold">{review.authorName}</span>
        {review.barberName && <> · майстер {review.barberName}</>} ·{' '}
        <time dateTime={review.createdAt}>{dateFmt.format(new Date(review.createdAt))}</time>
      </figcaption>
    </figure>
  );
}
