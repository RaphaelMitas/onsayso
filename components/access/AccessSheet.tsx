'use client';

import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Level, Subject } from '@/convex/lib/access';
import { peopleWords, plural } from '@/convex/lib/describe';
import { firstName, levelLabel, lowerFirst } from '@/lib/words';
import { Button, ButtonLink } from '../ui/Button';
import { Segmented } from '../ui/Choices';
import { SubjectMark, ToolMark } from '../ui/marks';
import { RowsLoading, Section } from '../ui/Page';
import { Empty, Row, Rows } from '../ui/Rows';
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
  const isPerson = subject.type === 'person';

  const changed = sheet.tools.filter((tool) => (edits[tool.toolId] ?? settingOf(tool)) !== settingOf(tool));
  const discard = () => setEdits({});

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
                      <p>{onlyPeople ? 'Only for one person at a time' : `${firstName(tool.owner ?? '')} runs it`}</p>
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
