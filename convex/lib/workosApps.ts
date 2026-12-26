import { z } from 'zod';
import { env } from '../_generated/server';
import { callOutside } from './outside';

const application = z.object({ id: z.string(), client_id: z.string() });
type Application = z.infer<typeof application>;

const page = z.object({ data: z.array(z.object({ application })) });
const LIMIT = '100';

export async function endSignIns(subject: string, isMeant: (application: Application) => boolean) {
  const list = new URL(
    `https://api.workos.com/user_management/users/${encodeURIComponent(subject)}/authorized_applications`,
  );
  const headers = { Authorization: `Bearer ${env.WORKOS_API_KEY}` };
  const query = new URL(list);
  query.searchParams.set('limit', LIMIT);
  const reply = await callOutside(query, { headers }, page);
  if (!reply.ok) return false;
  const ids = new Set(
    reply.data.data
      .map((each) => each.application)
      .filter(isMeant)
      .map(({ id }) => id),
  );
  const ended = [...ids].map(async (id) => {
    const answer = await callOutside(
      new URL(`${list}/${encodeURIComponent(id)}`),
      { method: 'DELETE', headers },
      z.unknown(),
    );
    return answer.ok || answer.status === 404;
  });
  return (await Promise.all(ended)).every(Boolean);
}
