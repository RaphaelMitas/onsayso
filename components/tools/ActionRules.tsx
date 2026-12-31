import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { Select } from '../ui/Fields';

type SavedAction = NonNullable<FunctionReturnType<typeof api.tools.get>>['actions'][number];
export type Rules = Pick<SavedAction, 'level' | 'check'>;

const levelOptions: { value: Rules['level']; label: string }[] = [
  { value: 'look', label: 'Looks things up' },
  { value: 'change', label: 'Changes things' },
];

const checkOptions: { value: Rules['check']; label: string }[] = [
  { value: 'run', label: 'AI apps do it without asking' },
  { value: 'ask', label: 'Ask the person first' },
  { value: 'always', label: 'Always ask, no exceptions' },
  { value: 'people', label: 'People only, not AI apps' },
];

type ActionRulesProps = {
  title: string;
  rules: Rules;
  pending?: boolean;
  onChange: (change: Partial<Rules>) => void;
  limitLabel?: string;
};

export function ActionRules({ title, rules, pending, onChange, limitLabel }: ActionRulesProps) {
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
        options={limitLabel ? [{ value: 'limit', label: limitLabel }, ...checkOptions] : checkOptions}
        pending={pending}
        onChange={(check) => onChange({ check })}
      />
    </div>
  );
}
