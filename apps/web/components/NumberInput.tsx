'use client';
import type { ComponentProps, FormEvent } from 'react';
import { cleanNumber } from '@/lib/runEntry';

/**
 * A text box for hours: as you type, anything other than digits and one decimal point (up to 2 decimals) is dropped.
 * The server still checks every value (parseHours in lib/runEntry.ts); this only stops typing mistakes early.
 */
export function NumberInput(props: Omit<ComponentProps<'input'>, 'type' | 'inputMode' | 'onInput'>) {
  const onInput = (e: FormEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const cleaned = cleanNumber(el.value);
    if (cleaned !== el.value) el.value = cleaned;
  };
  return <input {...props} type="text" inputMode="decimal" pattern={'\\d*(\\.\\d{1,2})?'} onInput={onInput}
    title="Numbers only, such as 160 or 37.5" />;
}
