/** Заглушка розділу, поки підвантажуються дані: тримає висоту, щоб сторінка не стрибала. */
export function SectionFallback({ className = 'min-h-[60vh]' }: { className?: string }) {
  return <div aria-hidden className={className} />;
}
