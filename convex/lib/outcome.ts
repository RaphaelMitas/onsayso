import { v } from 'convex/values';
import type { Infer } from 'convex/values';

const MAX_TEXT = 100_000;

export const outcome = v.union(
  v.object({ ok: v.literal(true), text: v.string() }),
  v.object({
    ok: v.literal(false),
    problem: v.string(),
    detail: v.optional(v.string()),
    ended: v.optional(v.union(v.literal('refused'), v.literal('unknown'))),
  }),
);

export type Outcome = Infer<typeof outcome>;

export function clip(text: string) {
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n[The rest was cut off.]` : text;
}
