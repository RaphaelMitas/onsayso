'use client';

import { useMutation } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { TextField } from '../ui/Fields';
import { Problem } from '../ui/Message';

export type Settings = FunctionReturnType<typeof api.settings.get>;

type CompanyFormProps = { settings: Settings; submitLabel: string; onSaved: () => void };

export function CompanyForm({ settings, submitLabel, onSaved }: CompanyFormProps) {
  const update = useMutation(api.settings.update);
  const { run, pending, problem } = useRun();
  const [companyName, setCompanyName] = useState(settings.setupDone ? settings.companyName : '');
  const [domains, setDomains] = useState(settings.emailDomains.join(', '));
  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await update({
        companyName,
        emailDomains: domains.split(/[\s,;]+/).filter(Boolean),
      });
      onSaved();
    });
  };
  return (
    <form onSubmit={save} className="grid max-w-lg gap-4">
      <TextField
        label="Company name"
        value={companyName}
        onChange={(event) => setCompanyName(event.target.value)}
        autoComplete="organization"
        required
      />
      <TextField
        label="Email domains"
        hint="Everyone at these domains can sign in. To let in only some people, leave this empty and invite them one by one under Access. Separate several with a comma."
        value={domains}
        onChange={(event) => setDomains(event.target.value)}
        placeholder="company.com"
        autoCapitalize="none"
        spellCheck={false}
      />
      <Problem>{problem}</Problem>
      <Button
        type="submit"
        look="primary"
        className="justify-self-start"
        pending={pending}
        disabled={!companyName.trim()}
      >
        {submitLabel}
      </Button>
    </form>
  );
}
