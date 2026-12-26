'use client';

import { useId } from 'react';

import { FIELD_CLASSES } from '../ui/classes';
import type { FieldSpec } from './fields';

interface NumberFieldProps {
  spec: FieldSpec;
  label: string;
  value: string;
  error: string;
  onChange: (value: string) => void;
}

/** A setting typed as text, so "1,5" and a half-typed value survive; the error is tied to the field. Beside another one, label, input and error share its rows, so a wrapped label or an error moves neither input out of line. */
export function NumberField({
  spec,
  label,
  value,
  error,
  onChange,
}: NumberFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="space-y-1 sm:row-span-3 sm:grid sm:grid-rows-subgrid sm:space-y-0 sm:pb-1">
      <label htmlFor={id} className="block self-end text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        name={spec.name}
        data-testid={`setting-${spec.name}`}
        type="text"
        inputMode={spec.step === 1 ? 'numeric' : 'decimal'}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        aria-invalid={error !== ''}
        aria-describedby={error ? errorId : undefined}
        className={`${FIELD_CLASSES} low-desktop:min-h-9 low-desktop:py-1`}
      />
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
