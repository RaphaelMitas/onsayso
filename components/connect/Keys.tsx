'use client';

import { useAction } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { TextField } from '../ui/Fields';
import { Problem } from '../ui/Message';

export type App = FunctionReturnType<typeof api.connection.get>['apps'][number];

export type MadeKey = FunctionReturnType<typeof api.agentKeys.create> & { name: string };
type MakeKeyProps = { name: string | null; onMade: (made: MadeKey) => void };

export function MakeKey({ name, onMade }: MakeKeyProps) {
  const create = useAction(api.agentKeys.create);
  const { run, pending, problem } = useRun();
  const [typed, setTyped] = useState('');
  const chosen = name ?? typed.trim();
  const make = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => onMade({ ...(await create({ name: chosen })), name: chosen }));
  };
  return (
    <form onSubmit={make} className="grid max-w-md justify-items-start gap-3">
      {!name && (
        <div className="w-full">
          <TextField
            label="What is your AI app called?"
            hint="This name shows up in your activity."
            value={typed}
            onValueChange={setTyped}
            maxLength={40}
            required
          />
        </div>
      )}
      <Problem>{problem}</Problem>
      <Button type="submit" look="primary" pending={pending} disabled={!chosen}>
        Create my key
      </Button>
    </form>
  );
}
