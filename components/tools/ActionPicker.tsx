import type { FunctionReturnType } from 'convex/server';
import { useRef, useState } from 'react';
import type { api } from '@/convex/_generated/api';
import { Button } from '../ui/Button';
import { Segmented } from '../ui/Choices';
import { SearchField } from '../ui/Fields';
import { Pager } from '../ui/Pager';
import { Empty } from '../ui/Rows';
import { Status } from '../ui/Status';
import type { Rules } from './ActionRules';
import { ActionRules } from './ActionRules';

export type AppAction = FunctionReturnType<typeof api.cloud.appActions>[number];
export type Chosen = Record<string, Rules>;
type View = 'everyday' | 'all' | 'picked';

const PAGE_SIZE = 10;
const riskWords = {
  destroys: 'Can remove or overwrite things',
  unlimited: 'Can do almost anything in this app',
};

export const choicesOf = (chosen: Chosen) =>
  Object.entries(chosen).map(([remoteName, rules]) => ({ remoteName, ...rules }));

function startRules({ level, risk }: AppAction): Rules {
  if (risk) return { level, check: 'always' };
  return { level, check: level === 'look' ? 'run' : 'ask' };
}

type ActionPickerProps = { actions: AppAction[]; chosen: Chosen; onChange: (chosen: Chosen) => void };

export function ActionPicker({ actions, chosen, onChange }: ActionPickerProps) {
  const everyday = actions.filter((action) => action.isEveryday);
  const picked = actions.filter(({ remoteName }) => chosen[remoteName]);
  const [view, setView] = useState<View>(everyday.length > 0 ? 'everyday' : 'all');
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const top = useRef<HTMLDivElement>(null);

  const words = text.trim().toLowerCase();
  const found = words
    ? actions.filter(({ title, summary }) => `${title} ${summary}`.toLowerCase().includes(words))
    : { everyday, all: actions, picked }[view];
  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const shownPage = Math.min(page, pages);
  const unpicked = everyday.filter(({ remoteName }) => !chosen[remoteName]);

  const search = (next: string) => {
    setText(next);
    setPage(1);
  };
  const show = (next: View) => {
    setView(next);
    search('');
  };
  const turnTo = (next: number) => {
    setPage(next);
    top.current?.scrollIntoView({ block: 'start' });
  };
  const toggle = (action: AppAction) => {
    const { [action.remoteName]: existing, ...rest } = chosen;
    onChange(existing ? rest : { ...chosen, [action.remoteName]: startRules(action) });
  };
  const pickEveryday = () =>
    onChange({ ...chosen, ...Object.fromEntries(unpicked.map((action) => [action.remoteName, startRules(action)])) });

  return (
    <div ref={top} className="grid scroll-mt-6 gap-3">
      <SearchField
        label={`Search all ${actions.length} actions`}
        value={text}
        onChange={(event) => search(event.target.value)}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        {words ? (
          <p aria-live="polite" className="text-soft">
            {found.length} of {actions.length} match
          </p>
        ) : (
          <Segmented<View>
            label="Which actions to show"
            value={view}
            onChange={show}
            options={[
              ...(everyday.length > 0 ? [{ value: 'everyday' as const, label: `Suggested ${everyday.length}` }] : []),
              { value: 'all', label: `All ${actions.length}` },
              { value: 'picked', label: `Picked ${picked.length}` },
            ]}
          />
        )}
        {!words && view === 'everyday' && unpicked.length > 0 && (
          <Button onClick={pickEveryday}>Pick all suggested</Button>
        )}
      </div>
      {found.length === 0 ? (
        <Empty>{words ? 'No action matches. Try another word.' : 'Nothing picked yet.'}</Empty>
      ) : (
        <ul aria-label="Actions" className="divide-y divide-line border-y border-line">
          {found.slice((shownPage - 1) * PAGE_SIZE, shownPage * PAGE_SIZE).map((action) => {
            const rules = chosen[action.remoteName];
            return (
              <li key={action.remoteName} className="py-3">
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4.5 flex-none accent-accent"
                    checked={rules !== undefined}
                    onChange={() => toggle(action)}
                  />
                  <span className="min-w-0">
                    <span className="block font-medium">{action.title}</span>
                    <span className="line-clamp-2 text-soft">{action.summary}</span>
                    {action.risk && <Status tone="no">{riskWords[action.risk]}</Status>}
                  </span>
                </label>
                {rules && (
                  <div className="pl-7.5">
                    <ActionRules
                      title={action.title}
                      rules={rules}
                      onChange={(change) => onChange({ ...chosen, [action.remoteName]: { ...rules, ...change } })}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Pager label="Pages of actions" page={shownPage} pages={pages} onChange={turnTo} />
    </div>
  );
}
