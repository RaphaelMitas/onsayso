import type { Infer } from 'convex/values';
import { v } from 'convex/values';
import { internal } from '../_generated/api';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { env } from '../_generated/server';

export const message = v.object({
  title: v.string(),
  text: v.string(),
  path: v.string(),
  until: v.number(),
});

export type Message = Infer<typeof message>;
type Words = Pick<Message, 'title' | 'text'>;
type Ring = { quiet: Words; full: Words; path: string; lastsMs: number };

export const MAX_DEVICES = 10;
const MAX_TITLE = 90;
const MAX_TEXT = 160;

export async function devicesOf(ctx: QueryCtx, personId: Id<'people'>) {
  return await ctx.db
    .query('devices')
    .withIndex('by_person', (q) => q.eq('personId', personId))
    .take(MAX_DEVICES);
}

function short(text: string, max: number) {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

function pathFor({ subject }: Doc<'people'>, path: string) {
  if (!env.DEMO_JWKS || !subject) return path;
  return `/api/demo/open?${new URLSearchParams({ person: subject, next: path })}`;
}

export async function ring(ctx: MutationCtx, people: Doc<'people'>[], { quiet, full, path, lastsMs }: Ring) {
  const until = Date.now() + lastsMs;
  for (const person of people.filter(({ status }) => status === 'active')) {
    for (const device of await devicesOf(ctx, person._id)) {
      const { title, text } = device.saysMore ? full : quiet;
      await ctx.scheduler.runAfter(0, internal.devices.send, {
        deviceId: device._id,
        message: { title: short(title, MAX_TITLE), text: short(text, MAX_TEXT), path: pathFor(person, path), until },
      });
    }
  }
}

export async function forgetDevices(ctx: MutationCtx, personId: Id<'people'>) {
  for (const { _id } of await devicesOf(ctx, personId)) await ctx.db.delete('devices', _id);
}
