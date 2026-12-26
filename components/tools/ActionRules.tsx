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
  { value: 'run', label: 'Agents go ahead' },
  { value: 'ask', label: 'Ask the person first' },
  { value: 'always', label: 'Always ask, no exceptions' },
];

type ActionRulesProps = { title: string; rules: Rules; disabled?: boolean; onChange: (change: Partial<Rules>) => void };

export function ActionRules({ title, rules, disabled, onChange }: ActionRulesProps) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <Select
        label={`What “${title}” does`}
        value={rules.level}
        options={levelOptions}
        disabled={disabled}
        onChange={(level) => onChange({ level })}
      />
      <Select
        label={`When agents use “${title}”`}
        value={rules.check}
        options={checkOptions}
        disabled={disabled}
        onChange={(check) => onChange({ check })}
      />
    </div>
  );
}
