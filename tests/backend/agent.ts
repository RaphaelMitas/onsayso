import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { vi } from 'vitest';
import { api } from '@/convex/_generated/api';
import { newCompany } from './company';

export const siteUrl = 'https://rackline.convex.site';
const appUrl = 'https://access.rackline.example';

export async function newCompanyWithAgents(options?: Parameters<typeof newCompany>[0]) {
  vi.stubEnv('CONVEX_SITE_URL', siteUrl);
  vi.stubEnv('APP_URL', appUrl);
  const company = await newCompany(options);
  const { t, as } = company;

  const post = (path: string, body: unknown, token?: string) =>
    t.fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });

  const agentWith = async (token: string, opensPage?: (url: string) => Promise<'accept' | 'cancel'>) => {
    const client = new Client(
      { name: 'test', version: '1.0.0' },
      opensPage && { capabilities: { elicitation: { url: {} } }, versionNegotiation: { mode: 'auto' } },
    );
    if (opensPage) {
      client.setRequestHandler('elicitation/create', async ({ params }) => ({
        action: 'url' in params ? await opensPage(params.url) : 'cancel',
      }));
    }
    const transport = new StreamableHTTPClientTransport(new URL('/mcp', siteUrl), {
      fetch: (url, init) => t.fetch(new URL(url).pathname, init),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    });
    await client.connect(transport);
    const call = async (name: string, input: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name, arguments: input });
      const texts = result.content.map((part) => (part.type === 'text' ? part.text : ''));
      return { text: texts.join('\n'), failed: result.isError === true };
    };
    const names = async () => (await client.listTools()).tools.map((tool) => tool.name);
    return { client, call, names };
  };

  const agentOf = async (person: string, name = 'Claude') => {
    const { key } = await as(person).action(api.agentKeys.create, { name });
    return { key, ...(await agentWith(key)) };
  };

  const runScheduled = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await t.finishInProgressScheduledFunctions();
  };

  const actionId = async (slug: string, name: string) => {
    const action = (await as('jonas').query(api.tools.get, { slug }))?.actions.find((each) => each.name === name);
    if (!action) throw new Error(`No action ${name} in ${slug}`);
    return action.id;
  };

  const lastCalls = (count = 1) => t.run(async (ctx) => await ctx.db.query('calls').order('desc').take(count));
  const waitingCheck = async (person: string) => (await as(person).query(api.checks.waiting, {}))[0];

  return { ...company, post, agentWith, agentOf, runScheduled, actionId, lastCalls, waitingCheck };
}
