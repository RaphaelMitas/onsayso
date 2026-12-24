'use server';

import { fetchMutation } from 'convex/nextjs';
import { ConvexError } from 'convex/values';
import { revalidatePath } from 'next/cache';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { samplePage, samplePath, sampleSession } from './session';

export type Answer = { ok: boolean; text: string };

const closed: Answer = { ok: false, text: 'This tool is no longer open for you.' };

export async function actOnSample(
  { slug, actionId }: { slug: string; actionId: Id<'actions'> },
  _previous: Answer | null,
  form: FormData,
): Promise<Answer> {
  const session = await sampleSession();
  const action = (await samplePage(slug))?.actions.find(({ id }) => id === actionId);
  if (!session || !action) return closed;
  const filled = action.fields.flatMap(({ name, isNumber }) => {
    const value = form.get(name);
    return typeof value === 'string' && value !== '' ? [[name, isNumber ? Number(value) : value]] : [];
  });
  try {
    const input = JSON.stringify(Object.fromEntries(filled));
    const outcome = await fetchMutation(api.samples.act, { slug, session, actionId, input });
    revalidatePath(samplePath(slug));
    return { ok: outcome.ok, text: outcome.ok ? outcome.text : outcome.problem };
  } catch (error) {
    if (error instanceof ConvexError) return { ok: false, text: String(error.data) };
    throw error;
  }
}
