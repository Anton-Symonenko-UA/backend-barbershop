'use client';

import { ArrowRightIcon, Loader2Icon } from 'lucide-react';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { requestCode, verifyCode, type CodeState } from '@/lib/customer/actions';

/** Вхід клієнта: номер телефону → код з SMS. Без паролів і реєстрації. */
export function CustomerLogin({ next }: { next?: string }) {
  const id = useId();
  const [phone, setPhone] = useState('+380 ');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<Extract<CodeState, { ok: true }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [wait, setWait] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const send = () =>
    start(async () => {
      setError(null);
      const res = await requestCode(phone);
      if (!res?.ok) {
        setError(res?.message ?? 'Не вдалося надіслати код');
        return;
      }
      setSent(res);
      setCode('');
      setWait(res.retryAfterSec);
      requestAnimationFrame(() => codeRef.current?.focus());
    });

  const verify = (value = code) =>
    start(async () => {
      setError(null);
      const res = await verifyCode(sent!.phone, value, next);
      if (res) setError(res.message);
    });

  if (!sent) {
    return (
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor={`${id}-phone`}>Номер телефону</Label>
          <Input
            id={`${id}-phone`}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="h-14 rounded-xl px-4 text-lg tabular-nums"
            aria-describedby={`${id}-hint`}
            aria-invalid={Boolean(error)}
          />
          <p id={`${id}-hint`} className="text-muted-foreground text-sm">
            Надішлемо SMS з кодом. Пароль не потрібен.
          </p>
        </div>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <Button
          type="submit"
          disabled={pending}
          className="h-14 rounded-full text-base font-semibold"
        >
          {pending ? (
            <Loader2Icon aria-hidden className="size-4 animate-spin" />
          ) : (
            <ArrowRightIcon aria-hidden className="size-4" />
          )}
          Отримати код
        </Button>
      </form>
    );
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        verify();
      }}
    >
      <p className="text-sm">
        Код надіслано на <span className="font-semibold tabular-nums">{sent.phone}</span>.{' '}
        <button
          type="button"
          className="text-primary underline underline-offset-4"
          onClick={() => setSent(null)}
        >
          Змінити номер
        </button>
      </p>
      {sent.devCode && (
        <p role="status" className="bg-muted rounded-lg p-3 text-sm">
          Режим розробки, SMS вимкнені. Ваш код:{' '}
          <span className="font-mono font-semibold">{sent.devCode}</span>
        </p>
      )}
      <div className="grid gap-2">
        <Label htmlFor={`${id}-code`}>Код з SMS</Label>
        <Input
          ref={codeRef}
          id={`${id}-code`}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '').slice(0, 6);
            setCode(v);
            // Шість цифр: входимо одразу, без зайвого кліку
            if (v.length === 6) verify(v);
          }}
          className="h-14 rounded-xl px-4 text-center font-mono text-2xl tracking-[0.5em]"
          aria-invalid={Boolean(error)}
        />
      </div>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <Button
        type="submit"
        disabled={pending || code.length !== 6}
        className="h-14 rounded-full text-base font-semibold"
      >
        {pending && <Loader2Icon aria-hidden className="size-4 animate-spin" />}
        Увійти
      </Button>
      <Button
        type="button"
        variant="ghost"
        disabled={pending || wait > 0}
        onClick={send}
        className="rounded-full"
      >
        {wait > 0 ? `Надіслати ще раз через ${wait} с` : 'Надіслати код ще раз'}
      </Button>
    </form>
  );
}
