'use client';

import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { momentWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { PlusIcon } from '../ui/icons';
import { ToolMark } from '../ui/marks';
import { notify } from '../ui/Notice';
import { RowsLoading, Section } from '../ui/Page';
import { Empty, Row, Rows, Tag } from '../ui/Rows';
import { Status } from '../ui/Status';
import type { Offer } from './AddOffer';
import { AddOffer, OfferState } from './AddOffer';
import type { Connector } from './isOnline';
import { isOnline } from './isOnline';
import type { Command } from './StartConnector';
import { NewConnector, RunIt, StartAgain } from './StartConnector';

export function AddOfficeTool() {
  const connectors = useQuery(api.connectors.list);
  const [creating, setCreating] = useState(false);
  const [command, setCommand] = useState<Command | null>(null);
  const started = command && connectors?.find(({ id }) => id === command.connectorId);
  const isDone = started && !started.isWaiting && started.lastSeenAt !== null && started.offers.length > 0;
  return (
    <div className="grid gap-9">
      <Section
        title="Office computers"
        note="A small program on a computer in your office brings the tools there to AI apps."
        aside={
          <Button look="primary" onClick={() => setCreating(true)}>
            <PlusIcon className="size-4" />
            Connect a computer
          </Button>
        }
      >
        {!connectors ? (
          <RowsLoading count={1} />
        ) : connectors.length === 0 ? (
          <Empty>None yet. It takes one command on a computer in your office.</Empty>
        ) : (
          <Rows>
            {connectors.map((connector) => (
              <ConnectorRow key={connector.id} connector={connector} onCommand={setCommand} />
            ))}
          </Rows>
        )}
      </Section>
      {connectors
        ?.filter((connector) => connector.offers.length > 0)
        .map((connector) => (
          <Offers key={connector.id} connector={connector} />
        ))}
      {creating && !started && (
        <NewConnector
          onMade={(made) => {
            setCommand(made);
            setCreating(false);
          }}
          onClose={() => setCreating(false)}
        />
      )}
      {started && !isDone && <RunIt connector={started} command={command} onClose={() => setCommand(null)} />}
    </div>
  );
}

function ConnectorState({ connector }: { connector: Connector }) {
  const now = useNow();
  if (!connector.lastSeenAt) return <Status tone="wait">Waiting for the command</Status>;
  if (isOnline(connector, now)) return <Status tone="ok">Connected</Status>;
  return <Status tone="no">Offline, last seen {momentWords(connector.lastSeenAt, now)}</Status>;
}

type ConnectorRowProps = { connector: Connector; onCommand: (command: Command) => void };

function ConnectorRow({ connector, onCommand }: ConnectorRowProps) {
  const revoke = useMutation(api.connectors.revoke);
  const { run, ...state } = useRun();
  const now = useNow();
  const [removing, setRemoving] = useState(false);
  const confirm = () =>
    run(async () => {
      await revoke({ connectorId: connector.id });
      notify(`${connector.name} is removed`);
    });
  return (
    <Row
      title={connector.name}
      meta={
        <>
          <ConnectorState connector={connector} />
          <span aria-hidden="true"> · </span>
          {plural(connector.offers.length, 'tool', 'tools')}
        </>
      }
      aside={
        <>
          {!isOnline(connector, now) && <StartAgain connector={connector} onMade={onCommand} />}
          <Button onClick={() => setRemoving(true)} aria-label={`Remove ${connector.name}`}>
            Remove
          </Button>
        </>
      }
    >
      {removing && (
        <ConfirmDialog
          title={`Remove ${connector.name}?`}
          confirm="Remove computer"
          danger
          onConfirm={confirm}
          onClose={() => setRemoving(false)}
          {...state}
        >
          <p>It is disconnected right away, and AI apps can no longer reach the tools behind it.</p>
        </ConfirmDialog>
      )}
    </Row>
  );
}

function Offers({ connector }: { connector: Connector }) {
  const now = useNow();
  const [offer, setOffer] = useState<Offer | null>(null);
  return (
    <Section title={`Tools from ${connector.name}`}>
      <Rows>
        {connector.offers.map((candidate) => (
          <Row
            key={candidate.slug}
            mark={<ToolMark slug={candidate.slug} name={candidate.name} />}
            title={candidate.name}
            href={candidate.added ? `/tools/${candidate.slug}` : undefined}
            meta={
              <>
                <OfferState offer={candidate} isOffline={!isOnline(connector, now)} />
                <span aria-hidden="true"> · </span>
                {plural(candidate.actions.length, 'action', 'actions')}
              </>
            }
            aside={
              candidate.added ? (
                <Tag>Added</Tag>
              ) : (
                <Button look="primary" onClick={() => setOffer(candidate)} aria-label={`Add ${candidate.name}`}>
                  Add
                </Button>
              )
            }
          />
        ))}
      </Rows>
      {offer && <AddOffer connector={connector} offer={offer} onClose={() => setOffer(null)} />}
    </Section>
  );
}
