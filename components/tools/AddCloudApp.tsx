'use client';

import { useAction } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { useViewer } from '../shell/viewer';
import { Button } from '../ui/Button';
import { Choices } from '../ui/Choices';
import { SearchField, Select, TextArea, TextField } from '../ui/Fields';
import { NextIcon } from '../ui/icons';
import { ToolMark } from '../ui/marks';
import { Hint, Problem } from '../ui/Message';
import { RowsLoading, Section } from '../ui/Page';
import { Empty, Row, Rows } from '../ui/Rows';
import type { Check } from './ActionsTab';
import { checkOptions, levelOptions } from './ActionsTab';

type App = FunctionReturnType<typeof api.cloud.searchApps>[number];
type AppAction = FunctionReturnType<typeof api.cloud.appActions>[number];
type Chosen = Record<string, { level: AppAction['level']; check: Check }>;

const SHOWN_ACTIONS = 40;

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
            <SearchField
              label="Search apps, for example Linear"
              value={text}
              onChange={(event) => setText(event.target.value)}
              required
            />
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
  const [text, setText] = useState('');

  const words = text.trim().toLowerCase();
  const found = actions.filter((action) => `${action.title} ${action.description}`.toLowerCase().includes(words));
  const count = Object.keys(chosen).length;

  const toggle = ({ remoteName, level }: AppAction) => {
    const { [remoteName]: existing, ...rest } = chosen;
    setChosen(existing ? rest : { ...chosen, [remoteName]: { level, check: level === 'look' ? 'run' : 'ask' } });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const { slug } = await addTool({
        app: app.slug,
        name,
        description,
        account,
        actions: Object.entries(chosen).map(([remoteName, settings]) => ({ remoteName, ...settings })),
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
          <TextField label="Name" value={name} onChange={(event) => setName(event.target.value)} required />
          <TextArea
            label="What is it for in your company?"
            hint="Agents read this too, to find the right tool."
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
      </Section>

      <Section
        title="What may agents do?"
        note="Pick what people need now. You can change or turn these off later, but not add more."
        aside={<span className="text-soft">{plural(count, 'action', 'actions')} picked</span>}
      >
        <div className="grid gap-3">
          {actions.length > 8 && (
            <SearchField label="Search actions" value={text} onChange={(event) => setText(event.target.value)} />
          )}
          <ul className="divide-y divide-line border-y border-line">
            {found.slice(0, SHOWN_ACTIONS).map((action) => {
              const settings = chosen[action.remoteName];
              const set = (change: Partial<Chosen[string]>) =>
                setChosen({ ...chosen, [action.remoteName]: { ...settings, ...change } });
              return (
                <li key={action.remoteName} className="py-3">
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4.5 flex-none accent-accent"
                      checked={settings !== undefined}
                      onChange={() => toggle(action)}
                    />
                    <span className="min-w-0">
                      <span className="block font-medium">{action.title}</span>
                      <span className="line-clamp-2 text-soft">{action.description}</span>
                    </span>
                  </label>
                  {settings && (
                    <div className="mt-2 flex flex-wrap gap-2 pl-7.5">
                      <Select
                        label={`What “${action.title}” does`}
                        value={settings.level}
                        options={levelOptions}
                        onChange={(level) => set({ level })}
                      />
                      <Select
                        label={`When agents use “${action.title}”`}
                        value={settings.check}
                        options={checkOptions}
                        onChange={(check) => set({ check })}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {found.length > SHOWN_ACTIONS && (
            <p className="text-soft">{found.length - SHOWN_ACTIONS} more. Search to find them.</p>
          )}
          {found.length === 0 && <p className="text-soft">No action matches.</p>}
        </div>
      </Section>

      <Choices<'personal' | 'shared'>
        legend={`Whose ${app.name} account do agents use?`}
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

      <div className="grid gap-3">
        {!me.isAdmin && <Hint>You will run this tool and decide who gets it. An admin has to turn it on first.</Hint>}
        <Problem>{problem}</Problem>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" look="primary" pending={pending} disabled={count === 0 || !name.trim()}>
            Add {name.trim() || app.name}
          </Button>
          {count === 0 && <span className="text-soft">Pick at least one action.</span>}
        </div>
      </div>
    </form>
  );
}
