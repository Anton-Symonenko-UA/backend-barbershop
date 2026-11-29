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
  if (!res.ok) throw new Error(`API ${res.status}`);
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
  // Онлайн-запис із ним не працює: /booking перевіряє isFallbackData і показує телефон.
  return fallbackServices;
}

/** Запасні дані з site.ts: id у них не з бази, тож для запису вони не годяться. */
export const isFallbackData = (services: PublicService[]) =>
  services.every((s) => fallbackServices.some((f) => f.id === s.id));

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

/** Чи працює онлайн-запис: якщо API лежить, показуємо телефон замість форми. */
export async function isBookingOnline(): Promise<boolean> {
  'use cache';
  cacheLife('seconds');
  try {
    const res = await fetch(`${SERVER_API_URL}/health`, {
      headers: serviceHeaders(),
      signal: AbortSignal.timeout(2000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Свіжі дані в обхід кешу: для /booking, коли в кеші лишився запасний прайс
 * (наприклад, сайт збирали без доступу до API). null, якщо API недоступне.
 */
export async function getBookingCatalogFresh(): Promise<{
  services: PublicService[];
  barbers: PublicBarber[];
} | null> {
  try {
    const [services, barbers] = await Promise.all([
      getJson<PublicService[]>('/services'),
      getJson<PublicBarber[]>('/barbers'),
    ]);
    return services.length > 0 ? { services, barbers } : null;
  } catch {
    return null;
  }
}
