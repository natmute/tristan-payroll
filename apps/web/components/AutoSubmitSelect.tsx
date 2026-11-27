'use client';
import type { ComponentProps } from 'react';

/** A dropdown that submits its form as soon as a different option is chosen (used by the run picker). */
export function AutoSubmitSelect(props: Omit<ComponentProps<'select'>, 'onChange'>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
