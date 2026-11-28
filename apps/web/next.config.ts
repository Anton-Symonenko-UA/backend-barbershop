import path from 'node:path';
import type { NextConfig } from 'next';

// Базові захисні заголовки для всіх сторінок
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Сайт не вбудовується в чужі iframe (захист від clickjacking)
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  ...(process.env.NODE_ENV === 'production'
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // Адмінка й особисті сторінки записів не кешуються проміжними проксі
      { source: '/admin/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
    ];
  },
  // Мінімальний сервер для Docker; корінь трасування: монорепо, бо @barbershop/shared лежить вище
  output: 'standalone',
  outputFileTracingRoot: path.join(process.cwd(), '../..'),
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // Фото з Unsplash (Unsplash License, дозволено комерційне використання)
    remotePatterns: [new URL('https://images.unsplash.com/photo-**')],
    formats: ['image/avif', 'image/webp'],
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
