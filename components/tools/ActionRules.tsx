import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { Select } from '../ui/Fields';

type SavedAction = NonNullable<FunctionReturnType<typeof api.tools.get>>['actions'][number];
export type SavedRules = Pick<SavedAction, 'level' | 'check'>;
export type Rules = SavedRules & { check: Exclude<SavedRules['check'], 'limit'> };

const levelOptions: { value: Rules['level']; label: string }[] = [
  { value: 'look', label: 'Looks things up' },
  { value: 'change', label: 'Changes things' },
];

const checkOptions: { value: SavedRules['check']; label: string }[] = [
  { value: 'run', label: 'AI apps go ahead' },
  { value: 'ask', label: 'Ask the person first' },
  { value: 'always', label: 'Always ask, no exceptions' },
  { value: 'people', label: 'People only, not AI apps' },
];

const limitOption = { value: 'limit' as const, label: 'Go ahead up to a limit' };

type ActionRulesProps = {
  title: string;
  rules: SavedRules;
  pending?: boolean;
  onChange: (change: Partial<Rules>) => void;
  onLimit?: () => void;
};

export function ActionRules({ title, rules, pending, onChange, onLimit }: ActionRulesProps) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <Select
        label={`What “${title}” does`}
        value={rules.level}
        options={levelOptions}
        pending={pending}
        onChange={(level) => onChange({ level })}
      />
      <Select
        label={`When AI apps use “${title}”`}
        value={rules.check}
        options={onLimit ? [limitOption, ...checkOptions] : checkOptions}
        pending={pending}
        onChange={(check) => (check === 'limit' ? onLimit?.() : onChange({ check }))}
      />
    </div>
  );
}
