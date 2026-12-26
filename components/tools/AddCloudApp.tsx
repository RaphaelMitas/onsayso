'use client';

import { useAction } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { useViewer } from '../shell/viewer';
import { Button } from '../ui/Button';
import { Choices } from '../ui/Choices';
import { SearchField, TextArea, TextField } from '../ui/Fields';
import { NextIcon } from '../ui/icons';
import { ToolMark } from '../ui/marks';
import { Hint, Problem } from '../ui/Message';
import { RowsLoading, Section } from '../ui/Page';
import { Empty, Row, Rows } from '../ui/Rows';
import type { AppAction, Chosen } from './ActionPicker';
import { ActionPicker, choicesOf } from './ActionPicker';

type App = FunctionReturnType<typeof api.cloud.searchApps>[number];

export function AddCloudApp() {
  const searchApps = useAction(api.cloud.searchApps);
  const loadActions = useAction(api.cloud.appActions);
  const { run, pending, problem } = useRun();
  const [text, setText] = useState('');
  const [apps, setApps] = useState<App[] | null>(null);
  const [picked, setPicked] = useState<{ app: App; actions: AppAction[] } | null>(null);

  if (picked) return <AppForm key={picked.app.slug} {...picked} onBack={() => setPicked(null)} />;

  const search = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => setApps(await searchApps({ text })));
  };
  const pick = (app: App) => void run(async () => setPicked({ app, actions: await loadActions({ app: app.slug }) }));

  return (
    <Section title="Which app?">
      <div className="grid gap-4">
        <form onSubmit={search} className="flex gap-2">
          <div className="flex-1">
            <SearchField label="Search apps, for example Linear" value={text} onValueChange={setText} required />
          </div>
          <Button type="submit" pending={pending}>
            Search
          </Button>
        </form>
        <Problem>{problem}</Problem>
        {pending ? (
          <RowsLoading />
        ) : (
          apps &&
          (apps.length === 0 ? (
            <Empty>No app found. Try another name.</Empty>
          ) : (
            <Rows label="Apps">
              {apps.map((app) => (
                <Row
                  key={app.slug}
                  mark={<ToolMark slug={app.slug} name={app.name} />}
                  title={app.name}
                  meta={<p className="line-clamp-2">{app.description}</p>}
                  aside={
                    <Button onClick={() => pick(app)} aria-label={`Choose ${app.name}`}>
                      Choose
                      <NextIcon className="size-4" />
                    </Button>
                  }
                />
              ))}
            </Rows>
          ))
        )}
      </div>
    </Section>
  );
}

function AppForm({ app, actions, onBack }: { app: App; actions: AppAction[]; onBack: () => void }) {
  const { me } = useViewer();
  const addTool = useAction(api.cloud.addTool);
  const { run, pending, problem } = useRun();
  const router = useRouter();
  const [name, setName] = useState(app.name);
  const [description, setDescription] = useState(app.description);
  const [account, setAccount] = useState<'personal' | 'shared'>('personal');
  const [chosen, setChosen] = useState<Chosen>({});
  const [record, setRecord] = useState<'yes' | 'no' | null>(null);

  const count = Object.keys(chosen).length;
  const canChange = Object.values(chosen).some((rules) => rules.level === 'change');
  const recording = record ?? (canChange ? null : 'no');
  const missing = count === 0 ? 'Pick at least one action.' : !recording && 'Choose if it records what AI apps send.';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const { slug } = await addTool({
        app: app.slug,
        name,
        description,
        account,
        actions: choicesOf(chosen),
        logInputs: recording === 'yes',
      });
      router.push(`/tools/${slug}`);
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-9">
      <Section
        title={app.name}
        aside={
          <Button look="quiet" onClick={onBack}>
            Choose another app
          </Button>
        }
      >
        <div className="grid max-w-lg gap-4">
          <TextField label="Name" value={name} onValueChange={setName} required />
          <TextArea
            label="What is it for in your company?"
            hint="AI apps read this too, to find the right tool."
            rows={2}
            value={description}
            onValueChange={setDescription}
          />
        </div>
      </Section>

      <Section
        title="What may AI apps do?"
        note="Pick what people need now. You can add more, change or turn off actions later."
      >
        <ActionPicker actions={actions} chosen={chosen} onChange={setChosen} />
      </Section>

      <Choices<'personal' | 'shared'>
        legend={`Whose ${app.name} account do AI apps use?`}
        value={account}
        onChange={setAccount}
        options={[
          {
            value: 'personal',
            label: 'Everyone’s own account',
            detail: `People connect their own account once. ${app.name} shows who did what.`,
          },
          ...(me.isAdmin
            ? [
                {
                  value: 'shared' as const,
                  label: 'One shared account',
                  detail: `You connect one account for everybody. ${app.name} can’t tell people apart, only the record here can.`,
                },
              ]
            : []),
        ]}
      />

      <div className="grid gap-2">
        <Choices<'yes' | 'no'>
          legend="Record what AI apps send?"
          value={recording}
          onChange={setRecord}
          options={[
            {
              value: 'yes',
              label: 'Yes, record it',
              detail: `If something goes wrong later, the record shows what exactly was sent to ${app.name}. That can include details about customers and colleagues.`,
            },
            {
              value: 'no',
              label: 'No, only what was done',
              detail: 'The record shows who did what and when, but not to whom or with which words.',
            },
          ]}
        />
        <p className="text-soft">Whoever runs this tool can change it later in its settings.</p>
      </div>

      <div className="grid gap-3">
        {!me.isAdmin && <Hint>You will run this tool and decide who gets it. An admin has to turn it on first.</Hint>}
        <Problem>{problem}</Problem>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" look="primary" pending={pending} disabled={!!missing || !name.trim()}>
            Add {name.trim() || app.name}
          </Button>
          {missing && <span className="text-soft">{missing}</span>}
        </div>
      </div>
    </form>
  );
}
