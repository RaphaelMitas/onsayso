import { useAction } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { slugOf } from '@/convex/lib/numbered';
import { joinWords } from '@/lib/words';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { Segmented } from '../ui/Choices';
import { CopyBlock } from '../ui/Copy';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { TextField } from '../ui/Fields';
import { Fold } from '../ui/Fold';
import { Problem } from '../ui/Message';
import { Status } from '../ui/Status';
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
      title="Connect a computer"
      confirm="Get the command"
      disabled={!name.trim()}
      onConfirm={() => void run(async () => onMade(await create({ name })))}
      onClose={onClose}
      {...state}
    >
      <TextField
        label="Name for this computer"
        hint="For example Berlin office."
        value={name}
        onValueChange={setName}
        maxLength={60}
        required
      />
    </ConfirmDialog>
  );
}

type RunItProps = { connector: Connector; command: Command; onClose: () => void };

export function RunIt({ connector: { name, lastSeenAt, isWaiting }, command, onClose }: RunItProps) {
  const [system, setSystem] = useState<System>(isOnWindows() ? 'windows' : 'unix');
  const isUsed = lastSeenAt !== null || !isWaiting;
  return (
    <Dialog title={`Connect ${name}`} onClose={onClose}>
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
        <CopyBlock label="Command to connect this computer" text={commandFor(system, command, name)} />
        <p className="text-soft">
          Works once, within an hour. The computer needs the free program{' '}
          <a
            href="https://nodejs.org"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-accent underline underline-offset-3"
          >
            Node.js, version 22 or newer
          </a>
          .
        </p>
      </div>
      <Fold label="What does it do there?">
        <p className="text-soft">
          It loads one file from this app into {folderOf(name)}. That computer calls this app, never the other way
          round, so your firewall stays as it is. It alone decides what is shared, nobody can add an address or a
          command from here. Keys and addresses stay there. Choose a computer where no AI app can use the terminal.
        </p>
      </Fold>
      <p role="status" className="border-t border-line pt-4">
        <Status tone={isUsed ? 'ok' : 'wait'}>
          {isUsed ? 'Connected. Go back to the terminal and choose what to share.' : 'Waiting for the command'}
        </Status>
      </p>
    </Dialog>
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
            Is the computer gone? A new command replaces it.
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
