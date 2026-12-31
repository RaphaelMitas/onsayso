import type { Rules } from './ActionRules';
import { ConfirmDialog } from '../ui/Dialog';

const effects = {
  run: 'AI apps then do this without asking anyone.',
  ask: 'People can then let their own AI app do this without asking each time.',
  always: 'AI apps can then do this, after a yes from the person each time.',
  people: '',
  limit: '',
} satisfies Record<Rules['check'], string>;

type LoosenRuleProps = {
  title: string;
  before: Rules;
  after: Rules;
  pending: boolean;
  problem: string | null;
  onConfirm: () => Promise<boolean>;
  onClose: () => void;
};

export function LoosenRule({ title, before, after, ...dialog }: LoosenRuleProps) {
  return (
    <ConfirmDialog title={`Loosen the rule for “${title}”?`} confirm="Loosen the rule" {...dialog}>
      {before.check !== after.check && <p>{effects[after.check]}</p>}
      {before.check === 'limit' && <p>The big ones then no longer come to the owner.</p>}
      {before.level !== after.level && (
        <p>Everyone who can only look things up in this tool can then use it too, and so can their AI apps.</p>
      )}
      <p>The change is written down in the history with your name.</p>
    </ConfirmDialog>
  );
}
