import type { PublicBarber, PublicService, ReviewsSummary } from '@barbershop/shared';
import { cacheLife, cacheTag } from 'next/cache';
import { fallbackServices, team } from '@/config/site';
import { SERVER_API_URL } from '@/lib/config';
import { serviceHeaders } from '@/lib/internal-headers';

// Публічні дані з API. Кешуються на кілька хвилин; якщо API недоступне,
// сайт показує запасний контент із config/site.ts і не падає.

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${SERVER_API_URL}${path}`, {
    headers: serviceHeaders(),
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) throw new Error(`${path} відповіло ${res.status}`);
  return (await res.json()) as T;
}

export async function getServices(): Promise<PublicService[]> {
  'use cache';
  cacheLife('minutes');
  cacheTag('services');
  try {
    const data = await getJson<PublicService[]>('/services');
    if (data.length > 0) return data;
  } catch {
    // нижче запасний прайс
  }
  // Запасне кешується так само (revalidate щохвилини), щоб збірка без API не падала.
  // Для онлайн-запису він не годиться: /booking бере свіжий каталог (getBookingCatalog).
  return fallbackServices;
}

const fallbackBarbers: PublicBarber[] = team.map((m) => ({
  id: m.slug,
  slug: m.slug,
  name: m.name,
  title: m.role,
  bio: null,
  specialty: m.specialty,
  experienceYears: m.years,
  photoUrl: m.src,
  instagram: null,
  serviceIds: [],
}));

export async function getBarbers(): Promise<PublicBarber[]> {
  'use cache';
  cacheLife('minutes');
  cacheTag('barbers');
  try {
    const data = await getJson<PublicBarber[]>('/barbers');
    if (data.length > 0) return data;
  } catch {
    // нижче запасні майстри
  }
  return fallbackBarbers;
}

export async function getReviews(): Promise<ReviewsSummary> {
  'use cache';
  cacheLife('minutes');
  cacheTag('reviews');
  try {
    return await getJson<ReviewsSummary>('/reviews');
  } catch {
    return { average: null, count: 0, items: [] };
  }
}

/** Каталог для запису або причина, чому його немає (показується лише в розробці). */
export type BookingCatalog =
  { ok: true; services: PublicService[]; barbers: PublicBarber[] } | { ok: false; reason: string };

/**
 * Свіжий каталог в обхід кешу для /booking. Саме він вирішує, чи працює онлайн-запис:
 * раніше окрема перевірка /health кешувалась, і якщо сайт стартував раніше за API
 * (звично для npm run dev), заглушка «тимчасово недоступний» висіла й після старту API.
 */
export async function getBookingCatalog(): Promise<BookingCatalog> {
  try {
    const [services, barbers] = await Promise.all([
      getJson<PublicService[]>('/services'),
      getJson<PublicBarber[]>('/barbers'),
    ]);
    if (services.length === 0) {
      return { ok: false, reason: 'У базі немає активних послуг (запусти npm run db:seed)' };
    }
    if (!barbers.some((b) => b.serviceIds.length > 0)) {
      return { ok: false, reason: 'У базі немає активних майстрів із послугами' };
    }
    return { ok: true, services, barbers };
  } catch (e) {
    return {
      ok: false,
      reason:
        `API ${SERVER_API_URL}: ${(e as Error).message}. ` +
        `Відкрий ${SERVER_API_URL}/health: там видно, чи працює база й чи застосовано міграції`,
    };
  }
}
