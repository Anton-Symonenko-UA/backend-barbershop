'use client';

// Остання межа помилок: спрацьовує, коли впав сам кореневий layout.
// Тут немає ні шрифтів, ні стилів сайту, тому розмітка проста й самодостатня.
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="uk">
      <body
        style={{
          fontFamily: 'system-ui, sans-serif',
          padding: '4rem 1.5rem',
          maxWidth: 560,
          margin: '0 auto',
        }}
      >
        <h1>Щось зламалось</h1>
        <p>Спробуйте оновити сторінку або запишіться телефоном.</p>
        <button
          type="button"
          onClick={reset}
          style={{ padding: '0.75rem 1.5rem', marginTop: '1rem' }}
        >
          Спробувати ще раз
        </button>
      </body>
    </html>
  );
}
