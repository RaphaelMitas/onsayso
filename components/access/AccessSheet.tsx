'use client';

import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Level, Subject } from '@/convex/lib/access';
import { peopleWords, plural } from '@/convex/lib/describe';
import { firstName, levelLabel, lowerFirst } from '@/lib/words';
import { Button, ButtonLink } from '../ui/Button';
import { Segmented } from '../ui/Choices';
import { ConfirmDialog } from '../ui/Dialog';
import { SubjectMark, ToolMark } from '../ui/marks';
import { RowsLoading, Section } from '../ui/Page';
import { Empty, Row, Rows } from '../ui/Rows';
import { Status } from '../ui/Status';
import type { Person } from './PersonDetails';
import { ManagePerson, WhyPerson } from './PersonDetails';
import { ReviewChanges } from './ReviewChanges';

type Sheet = FunctionReturnType<typeof api.access.sheet>;
type SheetTool = Sheet['tools'][number];
type Setting = Level | 'closed';

type AccessSheetProps = { subject: Subject; name: string; person?: Person };

const sourceWords = {
  directory: 'from the company directory',
  local: 'made here',
};

export function AccessSheet({ subject, name, person }: AccessSheetProps) {
  const sheet = useQuery(api.access.sheet, { subject });
  return (
    <div className="grid min-w-0 content-start gap-8">
      <div className="flex flex-wrap items-center gap-3">
        <SubjectMark type={subject.type} name={name} size="large" />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg leading-6 font-semibold tracking-tight">{name}</h2>
          <p className="text-soft">
            {person
              ? [person.team, person.email].filter(Boolean).join(', ')
              : sheet &&
                [peopleWords(sheet.size), sheet.source && sourceWords[sheet.source]].filter(Boolean).join(', ')}
          </p>
          {person && !person.signedIn && <Status tone="off">Has not signed in yet</Status>}
        </div>
        {subject.type === 'group' && <ButtonLink href={`/groups/${subject.id}`}>See who is in it</ButtonLink>}
      </div>
      {person && <WhyPerson person={person} />}
      {sheet ? <SheetTools sheet={sheet} name={name} isPaused={person?.status === 'suspended'} /> : <RowsLoading />}
      {person && <ManagePerson person={person} />}
    </div>
  );
}

const settingOf = (tool: SheetTool): Setting => tool.level ?? 'closed';

function SheetTools({ sheet, name, isPaused }: { sheet: Sheet; name: string; isPaused: boolean }) {
  const { subject } = sheet;
  const [edits, setEdits] = useState<Record<string, Setting>>({});
  const [reviewing, setReviewing] = useState(false);
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  const router = useRouter();
  const isPerson = subject.type === 'person';

  const changed = sheet.tools.filter((tool) => (edits[tool.toolId] ?? settingOf(tool)) !== settingOf(tool));
  const discard = () => setEdits({});

  const holdLinks = () => {
    const hold = (event: MouseEvent) => {
      const link = event.target instanceof Element && event.target.closest('a');
      if (!link || link.target || event.metaKey || event.ctrlKey || event.shiftKey) return;
      if (link.pathname + link.search === window.location.pathname + window.location.search) return;
      event.preventDefault();
      setLeavingTo(link.href);
    };
    document.addEventListener('click', hold, { capture: true });
    return () => document.removeEventListener('click', hold, { capture: true });
  };

  return (
    <Section
      title={
        isPerson
          ? `What is open for ${firstName(name)} personally`
          : `What ${subject.type === 'everyone' ? 'everyone' : name} can use`
      }
      note={isPerson ? 'Groups are shown below each tool. Change those at the group.' : undefined}
    >
      {sheet.tools.length === 0 ? (
        <Empty>There are no tools yet.</Empty>
      ) : (
        <Rows>
          {sheet.tools.map((tool) => {
            const setting = edits[tool.toolId] ?? settingOf(tool);
            const onlyPeople = !isPerson && !tool.allowGroups;
            return (
              <Row
                key={tool.toolId}
                mark={<ToolMark slug={tool.slug} name={tool.name} />}
                title={tool.name}
                meta={
                  <>
                    {tool.elsewhere.map((path) => (
                      <p key={path.name}>
                        Open through {path.name}: {lowerFirst(levelLabel[path.level])}
                      </p>
                    ))}
                    {tool.elsewhere.length === 0 && (
                      <p>
                        {onlyPeople
                          ? 'Can’t be opened for groups or everyone'
                          : `${firstName(tool.owner ?? '')} runs it`}
                      </p>
                    )}
                  </>
                }
                stacked
                aside={
                  <Segmented<Setting>
                    label={`${tool.name} for ${name}`}
                    value={setting}
                    disabled={onlyPeople || (isPaused && setting === 'closed')}
                    onChange={(next) => setEdits({ ...edits, [tool.toolId]: next })}
                    options={[
                      { value: 'closed', label: tool.elsewhere.length > 0 ? 'Nothing extra' : 'Closed' },
                      { value: 'look', label: 'Look up' },
                      { value: 'change', label: 'Look up and change' },
                    ]}
                  />
                }
              />
            );
          })}
        </Rows>
      )}
      {changed.length > 0 && (
        <div
          ref={holdLinks}
          role="status"
          className="sticky bottom-3 z-10 mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-edge bg-raised py-2 pr-2 pl-4 shadow-lg max-md:bottom-19"
        >
          <span className="flex-1 font-medium">{plural(changed.length, 'change', 'changes')} not saved yet</span>
          <Button onClick={discard}>Discard</Button>
          <Button look="primary" onClick={() => setReviewing(true)}>
            Review
          </Button>
        </div>
      )}
      {leavingTo && (
        <ConfirmDialog
          title={`Discard ${plural(changed.length, 'change', 'changes')}?`}
          confirm="Discard"
          cancel="Keep editing"
          danger
          pending={false}
          problem={null}
          onConfirm={() => {
            discard();
            router.push(leavingTo);
          }}
          onClose={() => setLeavingTo(null)}
        >
          <p>What you changed for {subject.type === 'everyone' ? 'everyone' : name} is not saved yet.</p>
        </ConfirmDialog>
      )}
      {reviewing && changed.length > 0 && (
        <ReviewChanges
          changes={changed.map((tool) => {
            const setting = edits[tool.toolId];
            return {
              tool: { id: tool.toolId, slug: tool.slug, name: tool.name },
              subject,
              subjectName: name,
              level: setting === 'closed' ? null : setting,
            };
          })}
          onSaved={() => {
            discard();
            setReviewing(false);
          }}
          onClose={() => setReviewing(false)}
        />
      )}
    </Section>
  );
}
