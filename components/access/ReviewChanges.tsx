'use client';

import { useMutation, useQueries, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Doc, Id } from '@/convex/_generated/dataModel';
import type { Level, Subject } from '@/convex/lib/access';
import { levelWords, peopleWords, plural } from '@/convex/lib/describe';
import { ownSignIn, doorWords } from '@/lib/doors';
import { useRun } from '@/lib/useRun';
import { firstName, levelLabel } from '@/lib/words';
import { ConfirmDialog } from '../ui/Dialog';
import { ToolMark } from '../ui/marks';
import { notify } from '../ui/Notice';

export type AccessChange = {
  tool: { id: Id<'tools'>; slug: string; name: string };
  subject: Subject;
  subjectName: string;
  level: Level | null;
};

type Counts = FunctionReturnType<typeof api.grants.preview>;

const NOT_FOR_YOURSELF =
  'This would open it for you alone, or for a group with fewer than 3 people who have signed in. Ask the owner or another admin.';

const isCounts = (value: Counts | Error | undefined): value is Counts =>
  value !== undefined && !(value instanceof Error);

function impact(
  { tool, subject, subjectName, level }: AccessChange,
  { size, gain, lose, keep, forYou }: Counts,
  browser: Doc<'tools'>['browser'],
) {
  const isPerson = subject.type === 'person';
  const who = isPerson ? firstName(subjectName) : subject.type === 'everyone' ? 'everyone' : peopleWords(size);
  const through = doorWords(browser);
  const outside = browser === 'own' && gain + lose > 0 ? [ownSignIn(tool.name)] : [];
  const verb = (count: number, one: string, many: string) => (count === 1 ? one : many);
  const lines: string[] = [];
  if (forYou === 'shared') lines.push('You get it too. The owner and the other admins are told.');
  if (forYou === 'alone')
    lines.push('You open this for yourself, as the only admin. It is marked, and the owner is told.');
  if (forYou === 'refused') lines.push(NOT_FOR_YOURSELF);
  if (level === null) {
    if (isPerson) {
      lines.push(
        lose > 0
          ? `${who} loses this access ${through}.`
          : keep > 0
            ? `${who} keeps ${tool.name} through a group.`
            : `Nothing changes for ${who}.`,
      );
    } else {
      if (lose > 0) lines.push(`${peopleWords(lose)} ${verb(lose, 'loses', 'lose')} this access.`);
      if (keep > 0) lines.push(`${keep} ${verb(keep, 'keeps', 'keep')} the same access another way.`);
      if (lose + keep === 0) lines.push('Nobody loses anything.');
    }
    return {
      title: `Close ${tool.name} for ${who}?`,
      button: isPerson ? `Close for ${who}` : lose > 0 ? `Close for ${peopleWords(lose)}` : 'Close it',
      lines: [...lines, ...outside],
    };
  }
  if (isPerson) {
    lines.push(
      lose > 0
        ? `${who} can only ${levelWords[level]} from now on.`
        : gain > 0
          ? `${who} can ${levelWords[level]} ${through} until you close it.`
          : keep > 0
            ? `${who} can already ${levelWords[level]} through a group.`
            : `Nothing changes for ${who}.`,
    );
  } else {
    if (gain > 0) lines.push(`${peopleWords(gain)} can newly ${levelWords[level]} ${through}.`);
    if (lose > 0) lines.push(`${peopleWords(lose)} can only ${levelWords[level]} from now on.`);
    if (keep > 0) lines.push(`Nothing changes for ${peopleWords(keep)}.`);
    if (subject.type === 'group') lines.push(`Anyone who joins ${subjectName} later gets it too.`);
    if (subject.type === 'everyone') lines.push('Anyone who joins the company later gets it too.');
  }
  if (lose > 0) {
    return {
      title: `Limit ${tool.name} to looking up for ${isPerson ? who : peopleWords(lose)}?`,
      button: 'Limit to looking up',
      lines: [...lines, ...outside],
    };
  }
  if (gain === 0) return { title: `Change ${tool.name} for ${who}?`, button: 'Save', lines };
  return {
    title: `Open ${tool.name} for ${who}?`,
    button: `Open for ${isPerson ? who : peopleWords(gain)}`,
    lines: [...lines, ...outside],
  };
}

type ReviewProps = {
  changes: AccessChange[];
  save?: () => Promise<void>;
  onSaved: () => void;
  onClose: () => void;
  children?: ReactNode;
};

export function ReviewChanges({ changes, save: saveTogether, onSaved, onClose, children }: ReviewProps) {
  const setGrant = useMutation(api.grants.set);
  const { run, pending, problem } = useRun();
  const [frozen, setFrozen] = useState<Record<string, Counts | Error | undefined> | null>(null);
  const queries = useMemo(
    () =>
      Object.fromEntries(
        changes.map(({ tool, subject, level }) => [
          tool.id,
          { query: api.grants.preview, args: { toolId: tool.id, subject, level } },
        ]),
      ),
    [changes],
  );
  const live = useQueries(queries);
  const tools = useQuery(api.tools.home);
  const previews = frozen ?? live;
  const rows = changes.flatMap((change) => {
    const counts = previews[change.tool.id];
    const tool = tools?.find(({ id }) => id === change.tool.id);
    return tool && isCounts(counts) ? [{ change, ...impact(change, counts, tool.browser) }] : [];
  });
  const isReady = rows.length === changes.length;
  const isRefused = Object.values(previews).some((counts) => isCounts(counts) && counts.forYou === 'refused');
  const only = changes.length === 1 ? rows[0] : undefined;
  const closesSomething = changes.every((change) => change.level === null);

  const save = () =>
    run(async () => {
      setFrozen(live);
      if (saveTogether) await saveTogether();
      else for (const { tool, subject, level } of changes) await setGrant({ toolId: tool.id, subject, level });
      notify(changes.length === 1 ? `${changes[0].tool.name} updated` : `${changes.length} changes saved`);
      onSaved();
    });

  return (
    <ConfirmDialog
      title={
        only?.title ??
        (changes.length === 1
          ? `Change ${changes[0].tool.name}`
          : `Save ${plural(changes.length, 'change', 'changes')} for ${changes[0].subjectName}?`)
      }
      mark={only && <ToolMark slug={only.change.tool.slug} name={only.change.tool.name} />}
      confirm={only?.button ?? `Save ${plural(changes.length, 'change', 'changes')}`}
      danger={closesSomething}
      disabled={!isReady || isRefused}
      pending={pending}
      problem={problem}
      onConfirm={() => void save()}
      onClose={onClose}
    >
      {only ? (
        <Lines lines={only.lines} />
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {rows.map(({ change, lines }) => (
            <li key={change.tool.id} className="flex gap-3 py-3">
              <ToolMark slug={change.tool.slug} name={change.tool.name} />
              <div className="min-w-0">
                <div className="font-medium">
                  {change.tool.name}: {change.level ? levelLabel[change.level].toLowerCase() : 'closed'}
                </div>
                <Lines lines={lines} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {children}
    </ConfirmDialog>
  );
}

function Lines({ lines }: { lines: string[] }) {
  return (
    <div className="grid gap-1 text-soft">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}
