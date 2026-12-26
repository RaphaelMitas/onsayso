import { Avatar, AvatarFallback } from '@ui-sdk/react/avatar';
import type { Infer } from 'convex/values';
import type { subject } from '@/convex/schema';
import { isRole } from '@/lib/words';
import { PersonIcon } from './icons';

const tiles = ['bg-tile-0', 'bg-tile-1', 'bg-tile-2', 'bg-tile-3', 'bg-tile-4', 'bg-tile-5'];

function tileFor(name: string) {
  const hash = [...name].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 3);
  return tiles[hash % tiles.length];
}

const sizes = { small: 'size-6', normal: 'size-8.5', large: 'size-12' };
const letters = { small: 'text-[11px]', normal: 'text-sm', large: 'text-xl' };
const people = { small: 'size-3.5', normal: 'size-5', large: 'size-7' };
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
      <AvatarFallback className="grid place-items-center">
        {isRole(name) ? <PersonIcon className={people[size]} /> : `${words[0].charAt(0)}${last}`.toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}

export function AgentMark({ size = 'normal' }: { size?: Size }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={`flex-none ${sizes[size]}`}>
      <path
        className="fill-ink"
        d="M24 3c12 0 21 8 21 19.5S36 42 24 42c-2.3 0-4.5-.3-6.5-.9l-9.3 4c-1 .4-2-.5-1.7-1.5l1.9-7C4.9 33 3 28 3 22.5 3 11 12 3 24 3Z"
      />
      <path
        className="fill-onink"
        d="M24 12c1 6.7 3.8 9.5 10.5 10.5C27.8 23.5 25 26.3 24 33c-1-6.7-3.8-9.5-10.5-10.5C20.2 21.5 23 18.7 24 12Z"
      />
    </svg>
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
