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
import { notify } from '../ui/Notice';
import { RowsLoading, Section } from '../ui/Page';
import { Empty, Row, Rows } from '../ui/Rows';
import { Status } from '../ui/Status';
import type { Offer } from './AddOffer';
import { AddOffer } from './AddOffer';
import type { Connector } from './isOnline';
import { isOnline } from './isOnline';
import type { Command } from './StartConnector';
import { FollowConnector, NewConnector, OfferRow, StartAgain } from './StartConnector';

export function AddOfficeTool() {
  const connectors = useQuery(api.connectors.list);
  const [creating, setCreating] = useState(false);
  const [command, setCommand] = useState<Command | null>(null);
  const followed = command && connectors?.find(({ id }) => id === command.connectorId);
  return (
    <div className="grid gap-9">
      <Section
        title="Connectors"
        note="A small program on a computer in the office reaches the tools there. One per office is enough."
        aside={
          <Button look="primary" onClick={() => setCreating(true)}>
            <PlusIcon className="size-4" />
            New connector
          </Button>
        }
      >
        {!connectors ? (
          <RowsLoading count={1} />
        ) : connectors.length === 0 ? (
          <Empty>None yet. A new one takes one command on a computer in the office.</Empty>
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
      {creating && !followed && (
        <NewConnector
          onMade={(made) => {
            setCommand(made);
            setCreating(false);
          }}
          onClose={() => setCreating(false)}
        />
      )}
      {followed && <FollowConnector connector={followed} command={command} onClose={() => setCommand(null)} />}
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
          confirm="Remove connector"
          danger
          onConfirm={confirm}
          onClose={() => setRemoving(false)}
          {...state}
        >
          <p>Its key stops working right away, and AI apps can no longer reach the tools behind it.</p>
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
          <OfferRow key={candidate.slug} offer={candidate} isOffline={!isOnline(connector, now)} onAdd={setOffer} />
        ))}
      </Rows>
      {offer && <AddOffer connector={connector} offer={offer} onClose={() => setOffer(null)} />}
    </Section>
  );
}
