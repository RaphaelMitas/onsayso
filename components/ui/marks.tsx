import { Avatar, AvatarFallback } from '@ui-sdk/react/avatar';
import type { Infer } from 'convex/values';
import type { subject } from '@/convex/schema';
import { ConnectIcon } from './icons';

const tiles = ['bg-tile-0', 'bg-tile-1', 'bg-tile-2', 'bg-tile-3', 'bg-tile-4', 'bg-tile-5'];

function tileFor(name: string) {
  const hash = [...name].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 3);
  return tiles[hash % tiles.length];
}

const sizes = { small: 'size-6', normal: 'size-8.5', large: 'size-12' };
const letters = { small: 'text-[11px]', normal: 'text-sm', large: 'text-xl' };
const initials = { small: 'text-[10px]', normal: 'text-xs', large: 'text-base' };

type Size = keyof typeof sizes;

export function ToolMark({ slug, name, size = 'normal' }: { slug: string; name: string; size?: Size }) {
  return (
    <Avatar
      aria-hidden="true"
      className={`grid flex-none place-items-center font-semibold ${size === 'large' ? 'rounded-xl' : 'rounded-lg'} ${sizes[size]} ${letters[size]} ${tileFor(slug)}`}
    >
      <AvatarFallback>{name.charAt(0).toUpperCase()}</AvatarFallback>
    </Avatar>
  );
}

export function PersonMark({ name, size = 'normal' }: { name: string; size?: Size }) {
  const words = name.split(' ');
  const last = words.length > 1 ? words[words.length - 1].charAt(0) : '';
  return (
    <Avatar
      aria-hidden="true"
      className={`grid flex-none place-items-center rounded-full border border-edge bg-fill font-semibold ${sizes[size]} ${initials[size]}`}
    >
      <AvatarFallback>{`${words[0].charAt(0)}${last}`.toUpperCase()}</AvatarFallback>
    </Avatar>
  );
}

export function AgentMark() {
  return (
    <span aria-hidden="true" className="grid size-8.5 flex-none place-items-center rounded-full bg-ink text-onink">
      <ConnectIcon />
    </span>
  );
}

export function GroupMark({ size = 'normal' }: { size?: Size }) {
  return (
    <span aria-hidden="true" className={`grid flex-none place-items-center ${sizes[size]}`}>
      <svg viewBox="0 0 32 24" className="w-[94%] fill-fill stroke-ink" strokeWidth="1.5">
        <circle cx="21.5" cy="12" r="8" />
        <circle cx="10.5" cy="12" r="8" />
      </svg>
    </span>
  );
}

export function SubjectMark({ type, name, size }: { type: Infer<typeof subject>['type']; name: string; size?: Size }) {
  return type === 'person' ? <PersonMark name={name} size={size} /> : <GroupMark size={size} />;
}
