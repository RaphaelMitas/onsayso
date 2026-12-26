import { z } from 'zod';
import { env } from '../_generated/server';
import type { Level } from './access';
import type { Reply } from './outside';
import { callOutside } from './outside';
import { refuse } from './refuse';

const API = 'https://backend.composio.dev/api/v3.1';
const PAGE = 500;
const APPS_SHOWN = 24;
const WRITING_HINTS = ['createHint', 'updateHint', 'destructiveHint'];
export const KEY_REJECTED = 'Cloud apps do not work right now. An admin has to check the Composio key.';

type Call = { method?: 'GET' | 'POST' | 'DELETE'; query?: Record<string, string>; body?: unknown };

const listOf = <T>(item: z.ZodType<T>) => z.object({ items: z.array(item), next_cursor: z.string().nullish() });

const toolkitListed = z.object({
  slug: z.string(),
  name: z.string(),
  no_auth: z.boolean().optional(),
  meta: z.object({ description: z.string(), logo: z.string() }),
});

const toolkitDetail = z.object({
  slug: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  composio_managed_auth_schemes: z.array(z.string()).default([]),
  auth_config_details: z
    .array(
      z.object({
        mode: z.string(),
        fields: z.object({ auth_config_creation: z.object({ required: z.array(z.unknown()) }) }),
      }),
    )
    .default([]),
  meta: z.object({ app_url: z.string().nullish() }),
});

const remoteTool = z.object({
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  human_description: z.string().optional(),
  toolkit: z.object({ slug: z.string(), name: z.string() }),
  input_parameters: z.record(z.string(), z.unknown()),
  tags: z.array(z.string()),
  is_deprecated: z.boolean().optional(),
});

const connectedAccount = z.object({
  id: z.string(),
  status: z.string(),
  is_disabled: z.boolean(),
  user_id: z.string().nullish(),
  toolkit: z.object({ slug: z.string() }),
  auth_config: z.object({ is_disabled: z.boolean() }),
});

const authConfig = z.object({
  id: z.string(),
  status: z.string(),
  is_composio_managed: z.boolean().optional(),
  toolkit: z.object({ slug: z.string() }),
});

export type Toolkit = z.infer<typeof toolkitDetail>;
export type RemoteTool = z.infer<typeof remoteTool>;

export async function callComposio<T>(path: string, shape: z.ZodType<T>, call: Call = {}): Promise<Reply<T>> {
  if (!env.COMPOSIO_API_KEY) refuse('Cloud apps are not set up yet. An admin has to add a Composio key.');
  const url = new URL(`${API}${path}`);
  for (const [name, value] of Object.entries(call.query ?? {})) url.searchParams.set(name, value);
  return await callOutside(
    url,
    {
      method: call.method ?? 'GET',
      headers: { 'x-api-key': env.COMPOSIO_API_KEY, 'Content-Type': 'application/json' },
      body: call.body === undefined ? undefined : JSON.stringify(call.body),
    },
    shape,
  );
}

function dataOf<T>(reply: Reply<T>, notFound?: string): T {
  if (reply.ok) return reply.data;
  if (reply.status === 401) refuse(KEY_REJECTED);
  if (reply.status === 404 && notFound) refuse(notFound);
  refuse('Cloud apps cannot be reached right now. Try again in a minute.');
}

export async function searchToolkits(text: string) {
  const query = { limit: String(APPS_SHOWN), sort_by: 'usage', type: 'native', ...(text ? { search: text } : {}) };
  const { items } = dataOf(await callComposio('/toolkits', listOf(toolkitListed), { query }));
  return items.filter((toolkit) => !toolkit.no_auth);
}

export async function loadToolkit(slug: string) {
  const toolkit = dataOf(
    await callComposio(`/toolkits/${encodeURIComponent(slug)}`, toolkitDetail),
    'This app does not exist.',
  );
  return toolkit.enabled ? toolkit : refuse(`${toolkit.name} is not available right now.`);
}

export async function loadRemoteTools(toolkit: string) {
  const tools: RemoteTool[] = [];
  let cursor: string | null | undefined;
  do {
    const query = { toolkit_slug: toolkit, limit: String(PAGE), ...(cursor ? { cursor } : {}) };
    const page = dataOf(await callComposio('/tools', listOf(remoteTool), { query }));
    tools.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor);
  return tools;
}

function newAuthConfig(toolkit: Toolkit) {
  if (toolkit.composio_managed_auth_schemes.some((scheme) => scheme !== 'NO_AUTH')) {
    return { type: 'use_composio_managed_auth' };
  }
  const simple = toolkit.auth_config_details.find(
    ({ mode, fields }) => mode !== 'NO_AUTH' && fields.auth_config_creation.required.length === 0,
  );
  return simple && { type: 'use_custom_auth', authScheme: simple.mode, credentials: {} };
}

export async function findSignIn(toolkit: Toolkit) {
  const query = { toolkit_slug: toolkit.slug, limit: '200' };
  const { items } = dataOf(await callComposio('/auth_configs', listOf(authConfig), { query }));
  const usable = items.filter(
    (config) => config.status === 'ENABLED' && sameToolkit(config.toolkit.slug, toolkit.slug),
  );
  const existing = usable.find((config) => !config.is_composio_managed) ?? usable[0];
  if (existing) return { id: existing.id };
  const create = newAuthConfig(toolkit);
  return create
    ? { create }
    : refuse(`An admin has to set up sign-in for ${toolkit.name} in the Composio dashboard first.`);
}

async function signInId(toolkit: Toolkit) {
  const signIn = await findSignIn(toolkit);
  if (signIn.id !== undefined) return signIn.id;
  const created = await callComposio('/auth_configs', z.object({ auth_config: z.object({ id: z.string() }) }), {
    method: 'POST',
    body: { toolkit: { slug: toolkit.slug }, auth_config: signIn.create },
  });
  return dataOf(created).auth_config.id;
}

export async function startConnection(args: { toolkit: string; userId: string; callbackUrl: string }) {
  const link = await callComposio(
    '/connected_accounts/link',
    z.object({ redirect_url: z.url({ protocol: /^https$/ }), connected_account_id: z.string() }),
    {
      method: 'POST',
      body: {
        auth_config_id: await signInId(await loadToolkit(args.toolkit)),
        user_id: args.userId,
        callback_url: args.callbackUrl,
      },
    },
  );
  const { redirect_url: url, connected_account_id: externalId } = dataOf(link);
  return { url, externalId };
}

export async function isConnected(args: { externalId: string; userId: string; toolkit: string }) {
  const { items } = dataOf(
    await callComposio('/connected_accounts', listOf(connectedAccount), {
      query: {
        connected_account_ids: args.externalId,
        user_ids: args.userId,
        toolkit_slugs: args.toolkit,
        statuses: 'ACTIVE',
      },
    }),
  );
  return items.some(
    (account) =>
      account.id === args.externalId &&
      account.status === 'ACTIVE' &&
      !account.is_disabled &&
      !account.auth_config.is_disabled &&
      sameToolkit(account.toolkit.slug, args.toolkit) &&
      (account.user_id ?? args.userId) === args.userId,
  );
}

export async function deleteConnection(externalId: string) {
  const path = `/connected_accounts/${encodeURIComponent(externalId)}`;
  const reply = await callComposio(path, z.object({ success: z.boolean() }), {
    method: 'DELETE',
    query: { revoke_on_delete: 'true' },
  });
  return reply.ok ? reply.data.success : reply.status === 404;
}

function sameToolkit(a: string, b: string) {
  return a.toLowerCase() === b.toLowerCase();
}

export function guessLevel(tags: string[]): Level {
  return tags.includes('readOnlyHint') && !WRITING_HINTS.some((hint) => tags.includes(hint)) ? 'look' : 'change';
}

function withoutToolkit(name: string, toolkit: string) {
  return name.toLowerCase().startsWith(`${toolkit.toLowerCase()}_`) ? name.slice(toolkit.length + 1) : name;
}

export function plainTitle({ name, toolkit }: Pick<RemoteTool, 'name' | 'toolkit'>) {
  const text = name.includes('_') ? withoutToolkit(name, toolkit.slug).replaceAll('_', ' ').toLowerCase() : name;
  const brand = new Map(toolkit.name.split(' ').map((word) => [word.toLowerCase(), word]));
  const words = text
    .trim()
    .split(/\s+/)
    .map((word) => brand.get(word.toLowerCase()) ?? (/^[A-Z][a-z]*$/.test(word) ? word.toLowerCase() : word));
  const title = words.join(' ');
  return title.charAt(0).toUpperCase() + title.slice(1);
}

export function actionName(remoteName: string, toolkit: string) {
  return withoutToolkit(remoteName, toolkit)
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_');
}
