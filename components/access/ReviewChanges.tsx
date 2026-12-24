'use client';

import { useMutation, useQueries } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useMemo, useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import type { Level, Subject } from '@/convex/lib/access';
import { levelWords, peopleWords, plural } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { firstName, levelLabel } from '@/lib/words';
import { ConfirmDialog } from '../ui/Dialog';
import { ToolMark } from '../ui/marks';
import { useNotify } from '../ui/Notice';

export type AccessChange = {
  tool: { id: Id<'tools'>; slug: string; name: string };
  subject: Subject;
  subjectName: string;
  level: Level | null;
};

type Counts = FunctionReturnType<typeof api.grants.preview>;

const isCounts = (value: Counts | Error | undefined): value is Counts =>
  value !== undefined && !(value instanceof Error);

function impact({ tool, subject, subjectName, level }: AccessChange, { size, gain, lose, keep }: Counts) {
  const isPerson = subject.type === 'person';
  const who = isPerson ? firstName(subjectName) : peopleWords(size);
  const verb = (count: number, one: string, many: string) => (count === 1 ? one : many);
  const lines: string[] = [];
  if (level === null) {
    if (isPerson) {
      lines.push(
        lose > 0
          ? `${who} loses this access, in the browser and through agents.`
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
      lines,
    };
  }
  if (isPerson) {
    lines.push(
      lose > 0
        ? `${who} can only ${levelWords[level]} from now on.`
        : gain > 0
          ? `${who} can ${levelWords[level]}, in the browser and through agents, until you close it.`
          : keep > 0
            ? `${who} can already ${levelWords[level]} through a group.`
            : `Nothing changes for ${who}.`,
    );
  } else {
    if (gain > 0) lines.push(`${peopleWords(gain)} can newly ${levelWords[level]}, in the browser and through agents.`);
    if (lose > 0) lines.push(`${peopleWords(lose)} can only ${levelWords[level]} from now on.`);
    if (keep > 0) lines.push(`Nothing changes for ${peopleWords(keep)}.`);
    if (subject.type === 'group') lines.push(`Anyone who joins ${subjectName} later gets it too.`);
    if (subject.type === 'everyone') lines.push('Anyone who joins the company later gets it too.');
  }
  if (lose > 0) {
    return {
      title: `Limit ${tool.name} to looking up for ${isPerson ? who : peopleWords(lose)}?`,
      button: 'Limit to looking up',
      lines,
    };
  }
  if (gain === 0) return { title: `Change ${tool.name} for ${who}?`, button: 'Save', lines };
  return {
    title: `Open ${tool.name} for ${who}?`,
    button: `Open for ${isPerson ? who : peopleWords(gain)}`,
    lines,
  };
}

type ReviewProps = { changes: AccessChange[]; onSaved: () => void; onClose: () => void };

export function ReviewChanges({ changes, onSaved, onClose }: ReviewProps) {
  const setGrant = useMutation(api.grants.set);
  const { run, pending, problem } = useRun();
  const notify = useNotify();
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
  const previews = frozen ?? live;
  const rows = changes.flatMap((change) => {
    const counts = previews[change.tool.id];
    return isCounts(counts) ? [{ change, ...impact(change, counts) }] : [];
  });
  const isReady = rows.length === changes.length;
  const only = changes.length === 1 ? rows[0] : undefined;
  const closesSomething = changes.every((change) => change.level === null);

  const save = () =>
    run(async () => {
      setFrozen(live);
      for (const { tool, subject, level } of changes) await setGrant({ toolId: tool.id, subject, level });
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
      disabled={!isReady}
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
