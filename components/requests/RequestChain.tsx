import { useViewer } from '../shell/viewer';
import type { ChainState } from '../ui/Chain';
import { Chain } from '../ui/Chain';
import type { RequestDetails } from './RequestReason';

const states = { waiting: 'waiting', approved: 'open', declined: 'stopped', withdrawn: 'locked' } satisfies Record<
  RequestDetails['status'],
  ChainState
>;
const passStates = { ready: 'open', used: 'done', gone: 'locked' } satisfies Record<string, ChainState>;
const passNotes = { ready: 'Once', used: undefined, gone: undefined };

function endingOf({ became }: RequestDetails): { state: ChainState; note: string } | null {
  const status = became?.status;
  if (status === 'failed' || status === 'refused') return { state: 'stopped', note: 'Did not work' };
  return status === 'unknown' ? { state: 'unsure', note: 'Not clear if it worked' } : null;
}

export function RequestChain({ request }: { request: RequestDetails }) {
  const { me } = useViewer();
  const { person, tool, agent, status, once, question } = request;
  const isClosed = status === 'approved' && !once && !request.openNow;
  const state = question?.isOpen ? 'asked' : isClosed ? 'locked' : states[status];
  const ending = endingOf(request);
  return (
    <Chain
      person={person.name}
      viewer={me.name}
      agent={agent}
      tool={tool}
      owner={request.decidedBy ?? (question?.isOpen ? question.by : null) ?? request.decider?.name ?? 'The owner'}
      state={ending?.state ?? (once ? passStates[once] : state)}
      note={ending?.note ?? (once ? passNotes[once] : undefined)}
    />
  );
}
