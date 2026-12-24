import type { FunctionReturnType } from 'convex/server';
import type { ReactNode } from 'react';
import { Fragment } from 'react';
import type { api } from '@/convex/_generated/api';
import { levelLabel, yourReason } from '@/lib/words';
import { GroupMark, PersonMark, ToolMark } from '../ui/marks';

export type ToolDetails = NonNullable<FunctionReturnType<typeof api.tools.get>>;

export function WhyChain({ tool, personName }: { tool: ToolDetails; personName: string }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {tool.reasons.map((reason) => {
        const steps: { key: string; mark: ReactNode; name: string }[] = [
          { key: 'you', mark: <PersonMark name={personName} size="small" />, name: 'You' },
          ...(reason.included ? [{ key: 'inner', mark: <GroupMark size="small" />, name: reason.included }] : []),
          ...(reason.type === 'person' ? [] : [{ key: 'group', mark: <GroupMark size="small" />, name: reason.name }]),
          { key: 'tool', mark: <ToolMark slug={tool.slug} name={tool.name} size="small" />, name: tool.name },
        ];
        return (
          <li key={reason.grantId} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5" aria-hidden="true">
              {steps.map((step, index) => (
                <Fragment key={step.key}>
                  {index > 0 && <span className="h-px w-5 bg-ink" />}
                  <span className="flex items-center gap-1.5 font-medium">
                    {step.mark}
                    {step.name}
                  </span>
                </Fragment>
              ))}
            </div>
            <p className="text-soft">
              {yourReason(reason)}. {levelLabel[reason.level]}.
            </p>
          </li>
        );
      })}
    </ul>
  );
}
