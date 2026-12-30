import { productName } from '@/lib/product';
import { useViewer } from '../shell/viewer';
import { GroupMark } from '../ui/marks';

const decision = {
  quiet: { title: 'Alex needs your decision', text: 'Open it to see what it is about.' },
  full: { title: 'Alex wants to issue refunds in Billing', text: 'Refund €20.00 to Robin Meyer' },
};
const ownOk = {
  quiet: { title: 'Claude needs your OK', text: 'Nothing happens before you say yes.' },
  full: { title: 'Claude needs your OK', text: 'Refund €20.00 to Robin Meyer' },
};

export function LockScreen({ saysMore }: { saysMore: boolean }) {
  const { me } = useViewer();
  const { quiet, full } = me.isAdmin || me.ownsTools ? decision : ownOk;
  const { title, text } = saysMore ? full : quiet;
  return (
    <figure className="grid gap-2">
      <figcaption className="text-soft">A message looks like this:</figcaption>
      <div className="rounded-xl bg-fill p-4 sm:px-8">
        <div className="flex items-start gap-3 rounded-2xl border border-line bg-raised px-3.5 py-3 shadow-sm">
          <GroupMark />
          <div className="min-w-0 flex-1" aria-live="polite">
            <p className="text-xs text-soft">{productName}</p>
            <p className="font-semibold wrap-anywhere">{title}</p>
            <p className="wrap-anywhere">{text}</p>
          </div>
        </div>
      </div>
    </figure>
  );
}
