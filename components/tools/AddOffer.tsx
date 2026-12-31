import { useMutation, useQuery } from 'convex/react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { riskOf, summaryOf } from '@/convex/lib/actionAdvice';
import { useRun } from '@/lib/useRun';
import { useViewer } from '../shell/viewer';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { ToolMark } from '../ui/marks';
import type { PickedPerson } from '../ui/PersonPicker';
import { PersonPicker } from '../ui/PersonPicker';
import { Status } from '../ui/Status';
import type { AppAction, Chosen } from './ActionPicker';
import { ActionPicker, choicesOf, startRules } from './ActionPicker';
import type { Connector } from './isOnline';

export type Offer = Connector['offers'][number];

function asAppAction({ name, title, description, level }: Offer['actions'][number]): AppAction {
  const risk = riskOf({ slug: name.toUpperCase(), tags: [] });
  const isEveryday = level === 'look' && !risk;
  const summary = summaryOf(description);
  return { remoteName: name, title, summary: summary === `${title}.` ? '' : summary, level, risk, isEveryday };
}

export function OfferState({ offer, isOffline }: { offer: Offer; isOffline: boolean }) {
  if (isOffline) return <Status tone="no">Offline</Status>;
  if (offer.isAnswering === undefined) return <Status tone="off">Not tried yet</Status>;
  return offer.isAnswering ? <Status tone="ok">It answers</Status> : <Status tone="no">It does not answer</Status>;
}

export function AddOffer({ connector, offer, onClose }: { connector: Connector; offer: Offer; onClose: () => void }) {
  const addTool = useMutation(api.connectors.addTool);
  const { run, ...state } = useRun();
  const router = useRouter();
  const { me } = useViewer();
  const [owner, setOwner] = useState<PickedPerson | null>(null);
  const admins = useQuery(api.settings.whatWeStore)?.admins ?? [];
  const actions = offer.actions.map(asAppAction);
  const [chosen, setChosen] = useState<Chosen>(() => {
    const [only, ...others] = actions;
    return only?.isEveryday && others.length === 0 ? { [only.remoteName]: startRules(only) } : {};
  });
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
      const { slug } = await addTool({
        connectorId: connector.id,
        offer: offer.slug,
        ownerId: owner.id,
        actions: choicesOf(chosen),
      });
      router.push(`/tools/${slug}`);
    });
  return (
    <ConfirmDialog
      title={`What may AI apps do in ${offer.name}?`}
      mark={<ToolMark slug={offer.slug} name={offer.name} />}
      confirm={`Add ${offer.name}`}
      disabled={Object.keys(chosen).length === 0}
      onConfirm={() => void confirm()}
      onClose={onClose}
      {...state}
    >
      <p className="text-soft">
        Only what you pick is on. The tool itself says what only looks things up. Change that if you know better.
      </p>
      <ActionPicker actions={actions} chosen={chosen} onChange={setChosen} />
      <p>
        {owner.id !== me.id
          ? `${owner.name} runs it and can use it right away. Nobody else can until it is opened for them.`
          : admins.length > 1
            ? 'You decide who gets it. Another admin has to open it for you first.'
            : 'You decide who gets it, and you can use it right away.'}
      </p>
      <p className="text-soft">
        The tool itself sees one sign-in for everyone, the one saved on that computer. Who did what is recorded here.
      </p>
    </ConfirmDialog>
  );
}
