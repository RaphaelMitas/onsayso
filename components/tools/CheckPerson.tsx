'use client';

import { useQuery } from 'convex/react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Subject } from '@/convex/lib/access';
import { levelWords } from '@/convex/lib/describe';
import { dayMonth, firstName, throughWords } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { PersonMark } from '../ui/marks';
import { RowsLoading } from '../ui/Page';
import type { PickedPerson } from '../ui/PersonPicker';
import { PersonPicker } from '../ui/PersonPicker';
import { onceMeta, onceWords } from './onceWords';
import { Row, Rows } from '../ui/Rows';
import type { ToolDetails } from './WhyChain';

type CheckPersonProps = { tool: ToolDetails; onOpen: (subject: Subject, name: string) => void; onClose: () => void };

export function CheckPerson({ tool, onOpen, onClose }: CheckPersonProps) {
  const [person, setPerson] = useState<PickedPerson | null>(null);
  if (person) {
    return (
      <Dialog
        key={person.id}
        title={`${person.name} and ${tool.name}`}
        mark={<PersonMark name={person.name} />}
        onClose={onClose}
      >
        <Answer tool={tool} person={person} onOpen={onOpen} />
        <Button className="justify-self-start" onClick={() => setPerson(null)}>
          Check someone else
        </Button>
      </Dialog>
    );
  }
  return (
    <Dialog key="find" title={`Can this person use ${tool.name}?`} onClose={onClose}>
      <PersonPicker label="Find by name, email or team" withPaused onPick={setPerson} />
    </Dialog>
  );
}

function Answer({ tool, person, onOpen }: Pick<CheckPersonProps, 'tool' | 'onOpen'> & { person: PickedPerson }) {
  const { me } = useViewer();
  const answer = useQuery(api.access.check, { toolId: tool.id, personId: person.id });
  if (!answer) return <RowsLoading count={1} />;
  const name = firstName(person.name);
  const page = me.isAdmin && (
    <Link href={`/access?who=${person.id}`} className="justify-self-start underline underline-offset-3">
      See everything {name} can use
    </Link>
  );
  const once = answer.once.length > 0 && (
    <Rows label="Allowed once">
      {answer.once.map(({ requestId, ...pass }) => (
        <Row key={requestId} href={`/requests/${requestId}`} title={onceWords(name, pass)} meta={onceMeta(pass)} />
      ))}
    </Rows>
  );
  if (answer.isPaused) {
    return (
      <>
        <p>
          <strong>No.</strong> {name} is paused and can’t use anything right now.
        </p>
        {page}
      </>
    );
  }
  if (!answer.level) {
    return (
      <>
        <p>
          <strong>No.</strong> {tool.name} is not open for everyone, for a group {name} is in, or for {name} personally.
        </p>
        {once}
        {page}
        {answer.isToolOn && (
          <Button
            look="primary"
            className="justify-self-start"
            onClick={() => onOpen({ type: 'person', id: person.id }, person.name)}
          >
            Open it for {name}
          </Button>
        )}
      </>
    );
  }
  return (
    <>
      <p>
        {answer.isToolOn ? (
          <>
            <strong>Yes.</strong> {name} can {levelWords[answer.level]}.
          </>
        ) : (
          <>
            <strong>Not now.</strong> {tool.name} is off. Once it is on, {name} can {levelWords[answer.level]}.
          </>
        )}
      </p>
      <Rows label="Why">
        {answer.reasons.map((reason) => (
          <Row
            key={reason.grantId}
            title={`${throughWords(reason)}: ${levelWords[reason.level]}`}
            meta={`Opened by ${reason.openedBy} on ${dayMonth(reason.openedAt)}`}
          />
        ))}
      </Rows>
      {once}
      {page}
    </>
  );
}
