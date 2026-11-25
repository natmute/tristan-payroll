'use client';
import { useState } from 'react';

const inputCls = 'w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500';

// Pick the deduction by name; its accounting code appears next to it, read-only.
// Codes are changed only by an administrator, in Lists & Codes.
export function DeductionPicker({ types }: { types: { id: string; name: string; code: string | null }[] }) {
  const [id, setId] = useState('');
  const code = types.find((t) => t.id === id)?.code;
  return (
    <>
      <div className="text-sm">
        <label htmlFor="deduction-type" className="mb-1 block text-slate-700">Deduction<span className="text-red-700" aria-hidden="true"> *</span></label>
        <select id="deduction-type" name="deduction_type_id" required value={id} onChange={(e) => setId(e.target.value)} className={inputCls}
          aria-describedby="deduction-type-hint">
          <option value="">Choose...</option>
          {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <p id="deduction-type-hint" className="mt-1 text-xs text-slate-500">Transfers add the Commission line automatically.</p>
      </div>
      <div className="text-sm">
        <label htmlFor="deduction-code" className="mb-1 block text-slate-700">Code</label>
        <input id="deduction-code" readOnly value={id ? code ?? 'None yet' : ''} aria-describedby="deduction-code-hint"
          className={`${inputCls} bg-slate-100 text-slate-700`} />
        <p id="deduction-code-hint" className="mt-1 text-xs text-slate-500">Fills in from the deduction. Only an administrator can change codes.</p>
      </div>
    </>
  );
}
