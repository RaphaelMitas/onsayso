import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { levelLabel, yourReason } from '@/lib/words';
import { Chain } from '../ui/Chain';

export type ToolDetails = NonNullable<FunctionReturnType<typeof api.tools.get>>;

export const YOUR_APP = 'Your AI app';

export function WhyChain({ tool, personName }: { tool: ToolDetails; personName: string }) {
  const hasActions = tool.actions.some((action) => action.enabled);
  return (
    <div className="border-y border-line py-4">
      {hasActions && tool.level && (
        <div className="mb-4 max-w-xl">
          <Chain
            person={personName}
            viewer={personName}
            agent={YOUR_APP}
            tool={tool}
            owner={tool.owner.name ?? 'The owner'}
            state="open"
            note={levelLabel[tool.usableLevel ?? tool.level]}
          />
        </div>
      )}
      <ul className="grid gap-1 text-soft">
        {tool.reasons.map((reason) => (
          <li key={reason.grantId}>
            {yourReason(reason)}. {levelLabel[tool.usableLevel === 'look' ? 'look' : reason.level]}.
          </li>
        ))}
      </ul>
    </div>
  );
}
