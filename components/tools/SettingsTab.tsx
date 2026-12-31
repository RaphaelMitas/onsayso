'use client';

import { useAction, useMutation } from 'convex/react';
import type { FunctionArgs } from 'convex/server';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { ownSignIn, doorWords } from '@/lib/doors';
import { useRun } from '@/lib/useRun';
import { useViewer } from '../shell/viewer';
import { Button } from '../ui/Button';
import { SwitchRow } from '../ui/Choices';
import { CopyBlock } from '../ui/Copy';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { TextArea, TextField } from '../ui/Fields';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Section } from '../ui/Page';
import type { PickedPerson } from '../ui/PersonPicker';
import { PersonPicker } from '../ui/PersonPicker';
import { Row, Rows } from '../ui/Rows';
import { FindWords } from './FindWords';
import { TurnOnButton } from './ToolRows';
import type { ToolDetails } from './WhyChain';

export function SettingsTab({ tool }: { tool: ToolDetails }) {
  const { me } = useViewer();
  const update = useMutation(api.tools.update);
  const remove = useMutation(api.tools.remove);
  const router = useRouter();
  const { run, pending, problem } = useRun();
  const [open, setOpen] = useState<'pause' | 'owner' | 'key' | 'remove' | null>(null);
  const [owner, setOwner] = useState<PickedPerson | null>(null);
  const close = () => {
    setOpen(null);
    setOwner(null);
  };

  const save = (change: Omit<FunctionArgs<typeof api.tools.update>, 'toolId'>, saved: string) =>
    void run(async () => {
      await update({ toolId: tool.id, ...change });
      notify(saved);
      close();
    });

  return (
    <>
      <DetailsForm key={`${tool.name}-${tool.description}`} tool={tool} />
      <FindWords tool={tool} />
      <Section title="Rules">
        <Rows>
          <SwitchRow
            label="Allow groups and everyone"
            detail={`When this is off, each person has to be added by name.${tool.kind === 'table' && !me.isAdmin ? ' For a table, only an admin can turn it on.' : ''}`}
            checked={tool.allowGroups}
            pending={pending}
            onChange={(allowGroups) => save({ allowGroups }, 'Saved')}
          />
          <SwitchRow
            label="Record what AI apps send"
            detail="Keeps the details of each action, for example a ride number, in the person’s own record. What the tool answers is not recorded."
            checked={tool.logInputs}
            pending={pending}
            onChange={(logInputs) => save({ logInputs }, 'Saved')}
          />
        </Rows>
        {!open && <Problem>{problem}</Problem>}
      </Section>
      <Section title="Running it">
        <Rows>
          <Row
            title="Owner"
            meta={
              tool.owner.id === me.id
                ? 'You decide who gets this tool.'
                : `${tool.owner.name} decides who gets this tool.`
            }
            aside={me.isAdmin && <Button onClick={() => setOpen('owner')}>Change owner</Button>}
          />
          {tool.browser === 'linked' && (
            <Row
              title="Access-check key"
              meta={
                tool.hasKey
                  ? 'The tool’s own website uses a key to check who may come in.'
                  : 'With a key, the tool’s own website can check here who may come in.'
              }
              aside={<Button onClick={() => setOpen('key')}>{tool.hasKey ? 'Replace key' : 'Create key'}</Button>}
            />
          )}
          <Row
            title={tool.status === 'active' ? 'Pause this tool' : tool.status === 'paused' ? 'Paused' : 'Not on yet'}
            meta={
              tool.status === 'active'
                ? 'Nobody can use it while it is paused. Everyone gets the same access back afterwards.'
                : tool.status === 'paused'
                  ? tool.pausedByAdmin
                    ? 'An admin paused it. Only an admin can turn it on again.'
                    : 'Nobody can use it right now.'
                  : 'An admin turns new tools on.'
            }
            aside={
              tool.status === 'active' ? (
                <Button onClick={() => setOpen('pause')}>Pause</Button>
              ) : (
                <TurnOnButton tool={tool} />
              )
            }
          />
          {(tool.kind === 'intranet' || tool.kind === 'table') && (
            <Row
              title="Remove this tool"
              meta="Closes it for everyone and takes it off the list. What was done with it stays in the record."
              aside={<Button onClick={() => setOpen('remove')}>Remove</Button>}
            />
          )}
        </Rows>
      </Section>
      {open === 'pause' && (
        <ConfirmDialog
          title={`Pause ${tool.name}?`}
          confirm="Pause it"
          danger
          pending={pending}
          problem={problem}
          onConfirm={() => save({ status: 'paused' }, `${tool.name} is paused`)}
          onClose={close}
        >
          <p>
            {tool.browser === 'own'
              ? `AI apps can’t use it from then on, whoever they work for. ${ownSignIn(tool.name)}`
              : `It stops for everyone right away ${doorWords(tool.browser)}.`}{' '}
            {me.isAdmin ? 'Only an admin can turn it on again.' : 'You can turn it on again any time.'}
          </p>
        </ConfirmDialog>
      )}
      {open === 'remove' && (
        <ConfirmDialog
          title={`Remove ${tool.name}?`}
          confirm="Remove it"
          danger
          pending={pending}
          problem={problem}
          onConfirm={() =>
            void run(async () => {
              await remove({ toolId: tool.id });
              notify(`${tool.name} is removed`);
              router.push('/');
            })
          }
          onClose={close}
        >
          <p>
            Everyone loses it right away.{' '}
            {tool.kind === 'table'
              ? 'Its headings and rows are deleted for good, also for you.'
              : 'If an admin adds it again, access starts from zero.'}
          </p>
        </ConfirmDialog>
      )}
      {open === 'owner' && !owner && (
        <Dialog title={`Who should run ${tool.name}?`} onClose={close}>
          <PersonPicker label="Find a person" except={[tool.owner.id]} onPick={setOwner} />
        </Dialog>
      )}
      {open === 'owner' && owner && (
        <ConfirmDialog
          title={`Hand ${tool.name} to ${owner.name}?`}
          confirm={`Make ${owner.name} the owner`}
          pending={pending}
          problem={problem}
          onConfirm={() => save({ ownerId: owner.id }, `${owner.name} runs ${tool.name} now`)}
          onClose={close}
        >
          <p>
            {owner.name} decides about requests from now on. {tool.owner.name} no longer does.
          </p>
        </ConfirmDialog>
      )}
      {open === 'key' && <KeyDialog tool={tool} onClose={close} />}
    </>
  );
}

function DetailsForm({ tool }: { tool: ToolDetails }) {
  const update = useMutation(api.tools.update);
  const { run, pending, problem } = useRun();
  const [name, setName] = useState(tool.name);
  const [description, setDescription] = useState(tool.description);
  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await update({ toolId: tool.id, name: name.trim(), description: description.trim() });
      notify('Saved');
    });
  };
  return (
    <Section title="Name and description">
      <form onSubmit={save} className="grid max-w-lg gap-4">
        <TextField label="Name" value={name} onValueChange={setName} required />
        <TextArea
          label="Description"
          hint={
            tool.kind === 'table'
              ? 'Colleagues and their AI apps see this and the name before they have the table.'
              : 'AI apps read this too, to find the right tool.'
          }
          rows={2}
          value={description}
          onValueChange={setDescription}
        />
        <Problem>{problem}</Problem>
        <Button
          type="submit"
          className="justify-self-start"
          pending={pending}
          disabled={name === tool.name && description === tool.description}
        >
          Save
        </Button>
      </form>
    </Section>
  );
}

function KeyDialog({ tool, onClose }: { tool: ToolDetails; onClose: () => void }) {
  const create = useAction(api.tickets.createToolKey);
  const { run, ...state } = useRun();
  const [key, setKey] = useState<string | null>(null);
  if (key) {
    return (
      <Dialog title={`Key for ${tool.name}`} onClose={onClose}>
        <p>Copy it now. It is shown only this once.</p>
        <CopyBlock label="Access-check key" text={key} />
        <Button look="primary" className="justify-self-start" onClick={onClose}>
          I have saved it
        </Button>
      </Dialog>
    );
  }
  return (
    <ConfirmDialog
      title={tool.hasKey ? `Replace the key of ${tool.name}?` : `Create a key for ${tool.name}?`}
      confirm={tool.hasKey ? 'Replace key' : 'Create key'}
      onConfirm={() => void run(async () => setKey((await create({ toolId: tool.id })).key))}
      onClose={onClose}
      {...state}
    >
      <p>
        {tool.hasKey
          ? 'The old key stops working right away. The tool’s website lets nobody in until it has the new one.'
          : 'Whoever builds the tool’s website puts this key into it. The key only answers questions about this one tool.'}
      </p>
    </ConfirmDialog>
  );
}
