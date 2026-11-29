'use client';

import { Loader2Icon } from 'lucide-react';
import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { updateName } from '@/lib/customer/actions';

export function NameForm() {
  const [state, action, pending] = useActionState(updateName, null);
  return (
    <form action={action} className="bg-card grid gap-3 rounded-2xl p-5 sm:flex sm:items-end">
      <label className="grid flex-1 gap-2 text-sm">
        Як до вас звертатися?
        <Input
          name="name"
          required
          minLength={2}
          autoComplete="given-name"
          className="h-12 rounded-xl px-4"
        />
      </label>
      <Button type="submit" disabled={pending} className="h-12 rounded-full px-6">
        {pending && <Loader2Icon aria-hidden className="size-4 animate-spin" />}
        Зберегти
      </Button>
      {state && !state.ok && (
        <p role="alert" className="text-destructive text-sm sm:basis-full">
          {state.message}
        </p>
      )}
    </form>
  );
}
