import { useAction } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { slugOf } from '@/convex/lib/numbered';
import { joinWords } from '@/lib/words';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { Segmented } from '../ui/Choices';
import { CopyBlock } from '../ui/Copy';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { TextField } from '../ui/Fields';
import { Fold } from '../ui/Fold';
import { ToolMark } from '../ui/marks';
import { Problem } from '../ui/Message';
import { Row, Rows, Tag } from '../ui/Rows';
import type { Tone } from '../ui/Status';
import { Status } from '../ui/Status';
import type { Offer } from './AddOffer';
import { AddOffer, OfferState } from './AddOffer';
import type { Connector } from './isOnline';

type System = 'unix' | 'windows';
export type Command = FunctionReturnType<typeof api.connectors.create>;

const FILE = 'onsayso.mjs';

const folderOf = (name: string) => `~/onsayso/${slugOf(name)}`;

function commandFor(system: System, { key, url }: Command, name: string) {
  const folder = folderOf(name);
  const file = `${window.location.origin}/${FILE}`;
  const start = `node ${FILE} join ${url} ${key}`;
  return system === 'windows'
    ? `mkdir -Force ${folder} | Out-Null; cd ${folder}; curl.exe -fsSo ${FILE} ${file}; ${start}`
    : `mkdir -p ${folder} && cd ${folder} && curl -fsSo ${FILE} ${file} && ${start}`;
}

const isOnWindows = () => navigator.userAgent.includes('Windows');

export function NewConnector({ onMade, onClose }: { onMade: (command: Command) => void; onClose: () => void }) {
  const create = useAction(api.connectors.create);
  const { run, ...state } = useRun();
  const [name, setName] = useState('');
  return (
    <ConfirmDialog
      title="New connector"
      confirm="Get the command"
      disabled={!name.trim()}
      onConfirm={() => void run(async () => onMade(await create({ name })))}
      onClose={onClose}
      {...state}
    >
      <TextField
        label="Where does it run?"
        hint="For example Berlin office."
        value={name}
        onValueChange={setName}
        maxLength={60}
        required
      />
    </ConfirmDialog>
  );
}

type FollowProps = { connector: Connector; command: Command; onClose: () => void };

export function FollowConnector({ connector, command, onClose }: FollowProps) {
  const [offer, setOffer] = useState<Offer | null>(null);
  if (offer) return <AddOffer connector={connector} offer={offer} onClose={onClose} />;
  const isConnected = connector.lastSeenAt !== null;
  return (
    <Dialog title={isConnected ? `${connector.name} is connected` : `Connect ${connector.name}`} onClose={onClose}>
      {isConnected ? (
        <Shared connector={connector} onAdd={setOffer} />
      ) : (
        <RunIt command={command} name={connector.name} isUsed={!connector.isWaiting} />
      )}
    </Dialog>
  );
}

function Steps({ steps }: { steps: { text: string; tone: Tone }[] }) {
  return (
    <ul role="status" className="grid gap-1.5 border-t border-line pt-4">
      {steps.map(({ text, tone }) => (
        <li key={text}>
          <Status tone={tone}>{text}</Status>
        </li>
      ))}
    </ul>
  );
}

function RunIt({ command, name, isUsed }: { command: Command; name: string; isUsed: boolean }) {
  const [system, setSystem] = useState<System>(isOnWindows() ? 'windows' : 'unix');
  return (
    <>
      <p>
        Paste this into a terminal on a computer that stays on and can reach your tools. It asks you there what to
        share.
      </p>
      <div className="grid gap-2">
        <Segmented<System>
          label="Which computer"
          value={system}
          onChange={setSystem}
          options={[
            { value: 'unix', label: 'Mac or Linux' },
            { value: 'windows', label: 'Windows PowerShell' },
          ]}
        />
        <CopyBlock label="Command to start the connector" text={commandFor(system, command, name)} />
        <p className="text-soft">
          Works once, within an hour. It needs{' '}
          <a
            href="https://nodejs.org"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-accent underline underline-offset-3"
          >
            Node 22 or newer
          </a>
          .
        </p>
      </div>
      <Fold label="What does it do there?">
        <p className="text-soft">
          It loads one file from this app into {folderOf(name)} and only connects outward. That computer alone decides
          what is shared, nobody can add an address or a command from here. Keys and addresses stay there. Choose a
          computer where no AI app can use the terminal.
        </p>
      </Fold>
      <Steps
        steps={[
          { text: isUsed ? 'Command used' : 'Waiting for the command', tone: isUsed ? 'ok' : 'wait' },
          { text: 'Connected', tone: isUsed ? 'wait' : 'off' },
          { text: 'Tool answered', tone: 'off' },
        ]}
      />
    </>
  );
}

function Shared({ connector, onAdd }: { connector: Connector; onAdd: (offer: Offer) => void }) {
  const isFirst = connector.offers.length === 0;
  return (
    <>
      {isFirst ? (
        <p>Go back to the terminal and choose what your company may use. It shows up here.</p>
      ) : (
        <Rows label="Shared tools">
          {connector.offers.map((offer) => (
            <OfferRow key={offer.slug} offer={offer} onAdd={onAdd} isMain />
          ))}
        </Rows>
      )}
      {isFirst ? (
        <Steps
          steps={[
            { text: 'Command used', tone: 'ok' },
            { text: 'Connected', tone: 'ok' },
            { text: 'Waiting for the first tool', tone: 'wait' },
          ]}
        />
      ) : (
        <p className="text-soft">
          You can share more in the terminal at any time. The terminal also asks if it may keep running in the
          background.
        </p>
      )}
    </>
  );
}

type OfferRowProps = { offer: Offer; onAdd: (offer: Offer) => void; isMain?: boolean; isOffline?: boolean };

export function OfferRow({ offer, onAdd, isMain = false, isOffline = false }: OfferRowProps) {
  return (
    <Row
      mark={<ToolMark slug={offer.slug} name={offer.name} />}
      title={offer.name}
      href={offer.added ? `/tools/${offer.slug}` : undefined}
      meta={
        <>
          <OfferState offer={offer} isOffline={isOffline} />
          <span aria-hidden="true"> · </span>
          {plural(offer.actions.length, 'action', 'actions')}
        </>
      }
      aside={
        offer.added ? (
          <Tag>Added</Tag>
        ) : (
          <Button look={isMain ? 'primary' : 'secondary'} onClick={() => onAdd(offer)} aria-label={`Add ${offer.name}`}>
            Add
          </Button>
        )
      }
    />
  );
}

export function StartAgain({ connector, onMade }: { connector: Connector; onMade: (command: Command) => void }) {
  const renew = useAction(api.connectors.renew);
  const { run, pending, problem } = useRun();
  const [explaining, setExplaining] = useState(false);
  const added = connector.offers.filter((offer) => offer.added).map(({ name }) => name);
  const makeNew = () => void run(async () => onMade(await renew({ connectorId: connector.id })));
  return (
    <>
      <Button
        pending={pending}
        onClick={connector.isWaiting ? makeNew : () => setExplaining(true)}
        aria-label={`Start ${connector.name}`}
      >
        {connector.isWaiting ? 'New command' : 'Start again'}
      </Button>
      {explaining && (
        <Dialog title={`Start ${connector.name} again`} onClose={() => setExplaining(false)}>
          <p>Is that computer on and online? Then run this there. Everything you shared is still saved.</p>
          <CopyBlock label="Command to start it again" text={`cd ${folderOf(connector.name)}; node ${FILE}`} />
          <p className="text-soft">
            Is the computer gone? A new command replaces the old key.
            {added.length > 0 &&
              ` It also turns off ${joinWords(added)} for everyone, until the owner or another admin turns it on again.`}
          </p>
          <Problem>{problem}</Problem>
          <Button pending={pending} className="justify-self-start" onClick={makeNew}>
            Make a new command
          </Button>
        </Dialog>
      )}
    </>
  );
}
