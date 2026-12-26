'use client';

import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Level, Subject } from '@/convex/lib/access';
import { peopleWords, plural } from '@/convex/lib/describe';
import { matches } from '@/convex/lib/matching';
import { focusChosen, focusOnMount } from '@/lib/focusOnMount';
import { firstName, levelLabel, lowerFirst } from '@/lib/words';
import { Button, ButtonLink } from '../ui/Button';
import { Segmented } from '../ui/Choices';
import { ConfirmDialog } from '../ui/Dialog';
import { SearchField } from '../ui/Fields';
import { Paged, WORTH_SEARCHING } from '../ui/LongList';
import { SubjectMark, ToolMark } from '../ui/marks';
import { RowsLoading, Section } from '../ui/Page';
import { Empty, Row, Rows } from '../ui/Rows';
import { Status } from '../ui/Status';
import { AgentAccess } from '../settings/AgentAccess';
import type { Person } from './PersonDetails';
import { ManagePerson, WhyPerson } from './PersonDetails';
import { ReviewChanges } from './ReviewChanges';

type Sheet = FunctionReturnType<typeof api.access.sheet>;
type SheetTool = Sheet['tools'][number];
type Setting = Level | 'closed';

type AccessSheetProps = { subject: Subject; name: string; person?: Person; isPicked: boolean; startsOnAll: boolean };

const sourceWords = {
  directory: 'from the company directory',
  local: 'made here',
};

export function AccessSheet({ subject, name, person, isPicked, startsOnAll }: AccessSheetProps) {
  const sheet = useQuery(api.access.sheet, { subject });
  return (
    <div className="grid min-w-0 content-start gap-8">
      <div className="flex flex-wrap items-center gap-3">
        <SubjectMark type={subject.type} name={name} size="large" />
        <div className="min-w-0 flex-1">
          <h2
            tabIndex={-1}
            ref={isPicked ? focusOnMount : undefined}
            className="text-lg leading-6 font-semibold tracking-tight"
          >
            {name}
          </h2>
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
      {sheet ? (
        <SheetTools sheet={sheet} name={name} isPaused={person?.status === 'suspended'} startsOnAll={startsOnAll} />
      ) : (
        <RowsLoading />
      )}
      {person && <ManagePerson person={person} />}
      {person && <AgentAccess personId={person.id} />}
    </div>
  );
}

const settingOf = (tool: SheetTool): Setting => tool.level ?? 'closed';

function heldLevel({ level, elsewhere }: SheetTool): Setting {
  const levels = [level, ...elsewhere.map((path) => path.level)];
  if (levels.includes('change')) return 'change';
  return levels.includes('look') ? 'look' : 'closed';
}

const settingWords = { ...levelLabel, closed: 'Closed' } satisfies Record<Setting, string>;

type HeldProps = { tool: SheetTool; isPerson: boolean; onlyPeople: boolean };

function Held({ tool, isPerson, onlyPeople }: HeldProps) {
  const { level, elsewhere, owner } = tool;
  const held = heldLevel(tool);
  const ways = [
    ...(level ? [{ name: isPerson ? 'Opened personally' : 'Opened here', level }] : []),
    ...elsewhere.map((path) => ({
      ...path,
      name: path.name === 'Everyone' ? 'Open to everyone' : `Through ${path.name}`,
    })),
  ];
  const closed = onlyPeople ? 'Opens only for people, one by one' : `${firstName(owner ?? '')} runs it`;
  return (
    <>
      <Status tone={held === 'closed' ? 'off' : 'ok'}>{settingWords[held]}</Status>
      {ways.length < 2 && (
        <>
          <span aria-hidden="true"> · </span>
          {ways[0]?.name ?? closed}
        </>
      )}
      {ways.length > 1 &&
        ways.map((way) => (
          <p key={way.name}>
            {way.name}: {lowerFirst(levelLabel[way.level])}
          </p>
        ))}
    </>
  );
}

type SheetToolsProps = { sheet: Sheet; name: string; isPaused: boolean; startsOnAll: boolean };

function SheetTools({ sheet, name, isPaused, startsOnAll }: SheetToolsProps) {
  const { subject } = sheet;
  const [edits, setEdits] = useState<Record<string, Setting>>({});
  const [revealed, setRevealed] = useState<string[]>([]);
  const [text, setText] = useState('');
  const openCount = sheet.tools.filter((tool) => heldLevel(tool) !== 'closed').length;
  const [view, setView] = useState<'open' | 'all'>(openCount > 0 && !startsOnAll ? 'open' : 'all');
  const [reviewing, setReviewing] = useState(false);
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  const router = useRouter();
  const isPerson = subject.type === 'person';

  const changed = sheet.tools.filter((tool) => (edits[tool.toolId] ?? settingOf(tool)) !== settingOf(tool));
  const unsaved = changed.length > 0 && `${plural(changed.length, 'change', 'changes')} not saved yet`;
  const discard = () => {
    setEdits({});
    setRevealed([]);
  };
  const isLong = sheet.tools.length > WORTH_SEARCHING;
  const shownTools = text.trim()
    ? sheet.tools.filter((tool) => matches(text, tool.name, tool.owner))
    : sheet.tools.filter((tool) => view === 'all' || heldLevel(tool) !== 'closed' || changed.includes(tool));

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

  const toolRow = (tool: SheetTool) => {
    const setting = edits[tool.toolId] ?? settingOf(tool);
    const onlyPeople = !isPerson && !tool.allowGroups;
    const canChange = !onlyPeople && !(isPaused && settingOf(tool) === 'closed');
    return (
      <Row
        key={tool.toolId}
        href={`/tools/${tool.slug}?tab=people`}
        mark={<ToolMark slug={tool.slug} name={tool.name} />}
        title={tool.name}
        meta={<Held tool={tool} isPerson={isPerson} onlyPeople={onlyPeople} />}
        stacked={revealed.includes(tool.toolId)}
        aside={
          revealed.includes(tool.toolId) ? (
            <div ref={focusChosen} className="max-sm:w-full">
              <Segmented<Setting>
                label={`${tool.name} for ${name}`}
                value={setting}
                onChange={(next) => setEdits({ ...edits, [tool.toolId]: next })}
                options={[
                  { value: 'closed', label: tool.elsewhere.length > 0 ? 'Nothing extra' : 'Closed' },
                  { value: 'look', label: 'Look up' },
                  { value: 'change', label: 'Look up and change' },
                ]}
              />
            </div>
          ) : (
            canChange && (
              <Button
                onClick={() => setRevealed([...revealed, tool.toolId])}
                aria-label={`Change ${tool.name} for ${name}`}
              >
                Change
              </Button>
            )
          )
        }
      />
    );
  };

  return (
    <Section
      title={
        isPerson
          ? `What is open for ${firstName(name)} personally`
          : `What ${subject.type === 'everyone' ? 'everyone' : name} can use`
      }
      note={isPerson ? 'What opens through a group is changed at the group.' : undefined}
    >
      {sheet.tools.length === 0 ? (
        <Empty>There are no tools yet.</Empty>
      ) : (
        <div className="grid gap-3">
          {isLong && <SearchField label="Search all tools" value={text} onValueChange={setText} />}
          {!text.trim() && (
            <Segmented<'open' | 'all'>
              label="Which tools to show"
              value={view}
              onChange={setView}
              options={[
                { value: 'open', label: `Open ${openCount}` },
                { value: 'all', label: `All ${sheet.tools.length}` },
              ]}
            />
          )}
          {shownTools.length === 0 ? (
            <Empty>
              {text.trim() ? `Nothing matches “${text.trim()}”.` : 'Nothing is open. Choose “All” to open something.'}
            </Empty>
          ) : (
            <Paged key={`${view} ${text}`} label="Pages of tools" items={shownTools}>
              {(page) => <Rows label="Tools">{page.map(toolRow)}</Rows>}
            </Paged>
          )}
        </div>
      )}
      <p role="status" className="sr-only">
        {unsaved}
      </p>
      {unsaved && (
        <div
          ref={holdLinks}
          className="sticky bottom-3 z-10 mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-edge bg-raised py-2 pr-2 pl-4 shadow-lg max-md:bottom-19"
        >
          <span className="flex-1 font-medium">{unsaved}</span>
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
