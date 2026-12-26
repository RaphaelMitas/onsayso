import type { Level } from '@/convex/lib/access';
import { covers } from '@/convex/lib/access';
import { levelLabel } from '@/lib/words';

export type Held = { everyone: Level | null; change: number; look: number };

const levels: Level[] = ['change', 'look'];

export function heldWords(tool: Held, size: number, wanted: Level) {
  const held = levels.filter((level) => tool.everyone === level || tool[level] > 0);
  if (held.length === 0) return null;
  const who = (level: Level) => {
    if (tool.everyone === level) return 'to everyone';
    return tool[level] === size ? 'for this whole group' : `for ${tool[level]} of ${size} people`;
  };
  return [
    ...held.map((level) => `Already open ${who(level)}: ${levelLabel[level].toLowerCase()}.`),
    ...(held.some((level) => covers(level, wanted)) ? ['The pilot does not limit that.'] : []),
  ].join(' ');
}
