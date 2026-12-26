import { YOUR_APP } from '@/components/tools/WhyChain';
import { useViewer } from '../shell/viewer';
import type { ChainState } from '../ui/Chain';
import { Chain } from '../ui/Chain';
import type { RequestDetails } from './RequestReason';

const states = { waiting: 'waiting', approved: 'open', declined: 'locked', withdrawn: 'locked' } satisfies Record<
  RequestDetails['status'],
  ChainState
>;
const passStates = { ready: 'open', used: 'done', gone: 'locked' } satisfies Record<string, ChainState>;

export function RequestChain({ request }: { request: RequestDetails }) {
  const { me } = useViewer();
  const { person, tool, agent, status, once } = request;
  return (
    <Chain
      person={person.name}
      viewer={me.name}
      agent={agent ?? YOUR_APP}
      tool={tool}
      owner={request.decidedBy ?? request.decider?.name ?? 'The owner'}
      state={once ? passStates[once] : states[status]}
      note={once === 'ready' ? 'Once' : undefined}
    />
  );
}
