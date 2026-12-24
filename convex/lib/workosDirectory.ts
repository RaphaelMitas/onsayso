import { z } from 'zod';
import { env } from '../_generated/server';
import { batches } from './batches';
import { callOutside } from './outside';
import { refuse } from './refuse';

const API = 'https://api.workos.com';
const PAGE = '100';
const GROUPS_AT_ONCE = 5;
const DISCONNECTED = ['unlinked', 'deleting'];

const directory = z.object({ id: z.string(), name: z.string(), state: z.string() });
const directoryGroup = z.object({ id: z.string(), name: z.string() });
const directoryUser = z.object({
  id: z.string(),
  email: z.string().nullish(),
  first_name: z.string().nullish(),
  last_name: z.string().nullish(),
  name: z.string().nullish(),
  state: z.string(),
  custom_attributes: z.object({ department_name: z.string().nullish().catch(null) }),
});

async function listAll<T>(path: string, item: z.ZodType<T>, filter: Record<string, string> = {}): Promise<T[]> {
  const page = z.object({ data: z.array(item), list_metadata: z.object({ after: z.string().nullish() }) });
  const items: T[] = [];
  let after: string | null | undefined;
  do {
    const url = new URL(`${API}${path}`);
    const query = { ...filter, limit: PAGE, order: 'asc', ...(after ? { after } : {}) };
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    const reply = await callOutside(url, { headers: { Authorization: `Bearer ${env.WORKOS_API_KEY}` } }, page);
    if (!reply.ok) {
      refuse(
        reply.status === 401
          ? 'WorkOS did not accept the key for the company directory. Nothing was changed.'
          : 'Could not load the whole company directory from WorkOS. Nothing was changed.',
      );
    }
    items.push(...reply.data.data);
    after = reply.data.data.length > 0 ? reply.data.list_metadata.after : null;
  } while (after);
  return items;
}

function profile(
  directoryId: string,
  { id, email, first_name, last_name, name, custom_attributes }: z.infer<typeof directoryUser>,
) {
  return {
    directoryId,
    directoryUserId: id,
    email: email?.toLowerCase() ?? null,
    name: name || [first_name, last_name].filter(Boolean).join(' ') || null,
    team: custom_attributes.department_name || null,
  };
}

async function loadGroups(directoryId: string) {
  const path = `/directories/${encodeURIComponent(directoryId)}`;
  const groups: { externalId: string; name: string; memberIds: string[] }[] = [];
  for (const batch of batches(await listAll(`${path}/groups`, directoryGroup), GROUPS_AT_ONCE)) {
    const loaded = batch.map(async ({ id, name }) => {
      const members = await listAll(`${path}/users`, directoryUser, { group: id });
      return { externalId: id, name, memberIds: members.map((member) => member.id) };
    });
    groups.push(...(await Promise.all(loaded)));
  }
  return groups;
}

export async function loadDirectories() {
  const directories = await listAll('/directories', directory);
  return await Promise.all(
    directories.map(async ({ id, name, state }) => {
      if (DISCONNECTED.includes(state)) return { name, users: [], groups: [] };
      const users = await listAll(`/directories/${encodeURIComponent(id)}/users`, directoryUser);
      return {
        name,
        users: users.filter((user) => user.state === 'active').map((user) => profile(id, user)),
        groups: await loadGroups(id),
      };
    }),
  );
}
