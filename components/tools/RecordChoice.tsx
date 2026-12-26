import { Choices } from '../ui/Choices';

export type Recording = 'yes' | 'no';

type RecordChoiceProps = { tool: string; value: Recording | null; onChange: (value: Recording) => void };

export function RecordChoice({ tool, value, onChange }: RecordChoiceProps) {
  return (
    <div className="grid gap-2">
      <Choices<Recording>
        legend="Record what AI apps send?"
        value={value}
        onChange={onChange}
        options={[
          {
            value: 'yes',
            label: 'Yes, record it',
            detail: `If something goes wrong later, the record shows what exactly was sent to ${tool}. That can include details about customers and colleagues.`,
          },
          {
            value: 'no',
            label: 'No, only what was done',
            detail: 'The record shows who did what and when, but not to whom or with which words.',
          },
        ]}
      />
      <p className="text-soft">Whoever runs this tool can change it later in its settings.</p>
    </div>
  );
}
