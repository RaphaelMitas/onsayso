'use client';

import { Button } from '@ui-sdk/react/button';
import { Field, FieldError, FieldLabel } from '@ui-sdk/react/field';
import { Input } from '@ui-sdk/react/input';
import { useActionState } from 'react';
import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { actOnSample } from './actions';

type Action = NonNullable<FunctionReturnType<typeof api.samples.page>>['actions'][number];

export function ActionForm({ slug, action }: { slug: string; action: Action }) {
  const [answer, submit, isRunning] = useActionState(actOnSample.bind(null, { slug, actionId: action.id }), null);
  return (
    <form action={submit} className="flex flex-col gap-3 rounded-xl border border-neutral-500/25 p-5">
      <h2 className="font-medium">{action.title}</h2>
      {action.fields.map((field) => (
        <Field key={field.name} name={field.name} className="flex flex-col gap-1 text-sm">
          <FieldLabel>{field.label}</FieldLabel>
          <Input
            type={field.isNumber ? 'number' : 'text'}
            required={field.isRequired}
            placeholder={field.hint}
            className="rounded-lg border border-neutral-500/40 bg-transparent px-3 py-2 text-base placeholder:text-neutral-500"
          />
          <FieldError className="text-no" />
        </Field>
      ))}
      <Button
        type="submit"
        disabled={isRunning}
        focusableWhenDisabled
        className="self-start rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white data-disabled:opacity-60 dark:bg-neutral-100 dark:text-neutral-900"
      >
        {isRunning ? 'One moment' : action.title}
      </Button>
      <p role="status" className="text-sm">
        {answer?.text}
      </p>
    </form>
  );
}
