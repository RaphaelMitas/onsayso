'use client';

import { useAction, useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { joinWords, momentWords } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { Button } from '../ui/Button';
import { CopyBlock } from '../ui/Copy';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { TextField } from '../ui/Fields';
import { PlusIcon } from '../ui/icons';
import { ToolMark } from '../ui/marks';
import { useNotify } from '../ui/Notice';
import { RowsLoading, Section } from '../ui/Page';
import type { PickedPerson } from '../ui/PersonPicker';
import { PersonPicker } from '../ui/PersonPicker';
import { Row, Rows, Tag } from '../ui/Rows';
import { Status } from '../ui/Status';

type Connector = FunctionReturnType<typeof api.connectors.list>[number];
type Offer = Connector['offers'][number];

const ONLINE_MS = 90_000;

export function AddOfficeTool() {
  const { me } = useViewer();
  return me.isAdmin ? <Connectors /> : <AddedByAdmins />;
}

function HowItWorks() {
  return (
    <p className="max-w-prose">
      Tools that only run inside the office are reached through a small program on a computer there. It connects
      outward, so nothing in the office network has to be opened. The tools it offers show up here.
    </p>
  );
}

export function AskAnAdmin({ children }: { children: ReactNode }) {
  const admins = useQuery(api.admins.names);
  if (!admins) return null;
  return (
    <p className="max-w-prose">
      Ask <span className="font-medium">{joinWords(admins)}</span>. {children}
    </p>
  );
}

function AddedByAdmins() {
  return (
    <Section title="Office tools are added by an admin">
      <div className="grid gap-3 border-y border-line py-4">
        <HowItWorks />
        <AskAnAdmin>Say which tool it is, where it runs and who should decide who gets it.</AskAnAdmin>
      </div>
    </Section>
  );
}

function Connectors() {
  const connectors = useQuery(api.connectors.list);
  const [creating, setCreating] = useState(false);
  return (
    <div className="grid gap-9">
      <Section
        title="Connectors"
        note="One per office or network is enough."
        aside={
          <Button onClick={() => setCreating(true)}>
            <PlusIcon className="size-4" />
            New connector
          </Button>
        }
      >
        {!connectors ? (
          <RowsLoading count={1} />
        ) : connectors.length === 0 ? (
          <div className="border-y border-line py-4">
            <HowItWorks />
          </div>
        ) : (
          <Rows>
            {connectors.map((connector) => (
              <ConnectorRow key={connector.id} connector={connector} />
            ))}
          </Rows>
        )}
      </Section>
      {connectors
        ?.filter((connector) => connector.offers.length > 0)
        .map((connector) => (
          <Offers key={connector.id} connector={connector} />
        ))}
      {creating && <CreateConnector onClose={() => setCreating(false)} />}
    </div>
  );
}

function ConnectorState({ connector }: { connector: Connector }) {
  const now = useNow();
  if (!connector.lastSeenAt) return <Status tone="wait">Waiting for it to connect</Status>;
  if (now - connector.lastSeenAt < ONLINE_MS) return <Status tone="ok">Connected</Status>;
  return <Status tone="no">Offline, last seen {momentWords(connector.lastSeenAt, now)}</Status>;
}

function ConnectorRow({ connector }: { connector: Connector }) {
  const revoke = useMutation(api.connectors.revoke);
  const { run, ...state } = useRun();
  const notify = useNotify();
  const [removing, setRemoving] = useState(false);
  const confirm = () =>
    run(async () => {
      await revoke({ connectorId: connector.id });
      notify(`${connector.name} is removed`);
      setRemoving(false);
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
        <Button onClick={() => setRemoving(true)} aria-label={`Remove ${connector.name}`}>
          Remove
        </Button>
      }
    >
      {removing && (
        <ConfirmDialog
          title={`Remove ${connector.name}?`}
          confirm="Remove connector"
          danger
          onConfirm={() => void confirm()}
          onClose={() => setRemoving(false)}
          {...state}
        >
          <p>Its key stops working right away, and agents can no longer reach the tools behind it.</p>
        </ConfirmDialog>
      )}
    </Row>
  );
}

function Offers({ connector }: { connector: Connector }) {
  const [offer, setOffer] = useState<Offer | null>(null);
  return (
    <Section title={`Tools from ${connector.name}`}>
      <Rows>
        {connector.offers.map((candidate) => (
          <Row
            key={candidate.slug}
            mark={<ToolMark slug={candidate.slug} name={candidate.name} />}
            title={candidate.name}
            meta={
              <>
                <p>{candidate.description}</p>
                <p>{joinWords(candidate.actions.map((action) => action.title))}</p>
              </>
            }
            aside={
              candidate.added ? (
                <Tag>Added</Tag>
              ) : (
                <Button onClick={() => setOffer(candidate)} aria-label={`Add ${candidate.name}`}>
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

type AddOfferProps = { connector: Connector; offer: Offer; onClose: () => void };

function AddOffer({ connector, offer, onClose }: AddOfferProps) {
  const addTool = useMutation(api.connectors.addTool);
  const { run, ...state } = useRun();
  const router = useRouter();
  const { me } = useViewer();
  const [owner, setOwner] = useState<PickedPerson | null>(null);
  if (!owner) {
    return (
      <Dialog title={`Who should run ${offer.name}?`} onClose={onClose}>
        <p className="text-soft">This person decides who gets the tool.</p>
        <PersonPicker label="Find a person" onPick={setOwner} />
      </Dialog>
    );
  }
  const confirm = () =>
    run(async () => {
      const { slug } = await addTool({ connectorId: connector.id, offer: offer.slug, ownerId: owner.id });
      router.push(`/tools/${slug}`);
    });
  return (
    <ConfirmDialog
      title={`Add ${offer.name}?`}
      mark={<ToolMark slug={offer.slug} name={offer.name} />}
      confirm={`Add ${offer.name}`}
      onConfirm={() => void confirm()}
      onClose={onClose}
      {...state}
    >
      <p>
        {owner.id === me.id
          ? 'You decide who gets it. If there are other admins, one of them has to open it for you.'
          : `${owner.name} runs it and can use it right away. Nobody else can until it is opened for them.`}
      </p>
    </ConfirmDialog>
  );
}

function CreateConnector({ onClose }: { onClose: () => void }) {
  const create = useAction(api.connectors.create);
  const connectors = useQuery(api.connectors.list);
  const { run, ...state } = useRun();
  const [name, setName] = useState('');
  const [created, setCreated] = useState<FunctionReturnType<typeof api.connectors.create> | null>(null);

  if (created) {
    const connector = connectors?.find((candidate) => candidate.id === created.connectorId);
    return (
      <Dialog title={`Start ${name}`} onClose={onClose}>
        <p>
          Run this on a computer in the office that can reach the tools, in the folder of this project. The key is shown
          only this once.
        </p>
        <CopyBlock
          label="Command to start the connector"
          text={`CONNECTOR_KEY=${created.key} CONVEX_URL=${created.url} node connector/index.ts --config connector.json`}
        />
        <p className="text-soft">
          The file connector.json lists the tools and what may be done with them. There is an example in
          examples/dock-console.
        </p>
        <p role="status">{connector && <ConnectorState connector={connector} />}</p>
        <Button look="primary" className="justify-self-start" onClick={onClose}>
          Done
        </Button>
      </Dialog>
    );
  }
  return (
    <ConfirmDialog
      title="New connector"
      confirm="Create connector"
      disabled={!name.trim()}
      onConfirm={() => void run(async () => setCreated(await create({ name })))}
      onClose={onClose}
      {...state}
    >
      <TextField
        label="Where does it run?"
        hint="For example Berlin office."
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={60}
        required
      />
    </ConfirmDialog>
  );
}
