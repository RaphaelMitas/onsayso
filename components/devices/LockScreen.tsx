import { productName } from '@/lib/product';
import { GroupMark } from '../ui/marks';

type LockScreenProps = { caption: string; title: string; text: string };

export function LockScreen({ caption, title, text }: LockScreenProps) {
  return (
    <figure className="grid gap-2">
      <figcaption className="text-soft">{caption}</figcaption>
      <div className="rounded-xl bg-fill p-4 sm:px-8">
        <div className="flex items-start gap-3 rounded-2xl border border-line bg-raised px-3.5 py-3 shadow-sm">
          <GroupMark />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-soft">{productName}</p>
            <p className="font-semibold wrap-anywhere">{title}</p>
            <p className="wrap-anywhere">{text}</p>
          </div>
        </div>
      </div>
    </figure>
  );
}
