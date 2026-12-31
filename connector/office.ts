import type { FunctionArgs, FunctionReturnType } from 'convex/server';
import type { api } from '../convex/_generated/api.js';
import type { Outcome } from '../convex/lib/outcome.ts';
import type { ActionConfig, Config, ServerConfig, ToolConfig } from './config.ts';
import { fieldsIn, offerOf } from './config.ts';
import { requestFor, send } from './send.ts';
import type { Server } from './servers.ts';
import { actionsFrom, namesFor, openServer } from './servers.ts';
import { messageOf } from './terminal.ts';

type Offer = FunctionArgs<typeof api.connectors.announce>['offers'][number];
type Announced = FunctionReturnType<typeof api.connectors.announce>;
type Job = NonNullable<FunctionReturnType<typeof api.jobs.claim>>;
type Way = {
  config: Config;
  announce: (offers: Offer[]) => Promise<Announced>;
  save: (config: Config) => void;
  say: (text: string) => void;
};

const TRYING = 'connector-check';

const withAdded = <T extends { slug: string }>(list: T[], next: T) => [
  ...list.filter(({ slug }) => slug !== next.slug),
  next,
];

const offerOfServer = ({ slug, name, description, actions }: ServerConfig, isAnswering?: boolean): Offer => ({
  slug,
  name,
  description,
  isAnswering,
  actions,
});

export async function tryAction(action: ActionConfig, secrets: Config['secrets']): Promise<Outcome | null> {
  const input = action.example ?? (fieldsIn(action).length === 0 ? {} : null);
  if (action.level !== 'look' || !input) return null;
  try {
    return await send(requestFor(action, { input, person: TRYING, env: { ...process.env, ...secrets } }), 'look');
  } catch (error) {
    return { ok: false, problem: messageOf(error) };
  }
}

export function openOffice({ config: first, announce, save, say }: Way) {
  let config = first;
  const servers = new Map<string, Server>();
  const offers = new Map<string, Offer>();

  const tellAll = async () => await announce([...offers.values()]);

  const isShared = (slug: string) => [...config.tools, ...config.servers].some((entry) => entry.slug === slug);

  async function offerTool(tool: ToolConfig) {
    const results = [];
    for (const action of tool.actions) {
      const result = await tryAction(action, config.secrets);
      if (result) results.push(result.ok);
    }
    if (!isShared(tool.slug)) return;
    offers.set(tool.slug, { ...offerOf(tool), isAnswering: results.length > 0 ? results.every(Boolean) : undefined });
  }

  async function askServer(entry: ServerConfig, server: Server) {
    const { tools } = await server.list();
    const names = namesFor(
      tools.map(({ name }) => name),
      entry.names,
    );
    return { ...entry, names, actions: actionsFrom(tools, names) };
  }

  function keepServer(slug: string, server: Server) {
    server.watch(() => void refresh(slug));
    servers.set(slug, server);
  }

  function keep(next: Config) {
    config = next;
    save(config);
  }

  async function refresh(slug: string) {
    const entry = config.servers.find((candidate) => candidate.slug === slug);
    const server = servers.get(slug);
    if (!entry || !server) return;
    const wasAnswering = offers.get(slug)?.isAnswering;
    try {
      const next = await askServer(entry, server);
      if (servers.get(slug) !== server) return;
      offers.set(slug, offerOfServer(next, true));
      const isChanged = JSON.stringify(next) !== JSON.stringify(entry);
      if (isChanged) keep({ ...config, servers: config.servers.map((each) => (each.slug === slug ? next : each)) });
      if (isChanged || !wasAnswering) await tellAll();
      if (isChanged) say(`${entry.name} changed what it can do. New and changed actions are off until someone looks.`);
    } catch (error) {
      if (wasAnswering === false || servers.get(slug) !== server) return;
      offers.set(slug, offerOfServer(entry, false));
      await tellAll();
      say(`${entry.name} does not start: ${messageOf(error)}`);
    }
  }

  async function tryAgain(slugs: string[]) {
    for (const tool of config.tools.filter(({ slug }) => slugs.includes(slug))) {
      const wasAnswering = offers.get(tool.slug)?.isAnswering;
      await offerTool(tool);
      const { isAnswering } = offers.get(tool.slug) ?? {};
      if (isAnswering === wasAnswering) continue;
      await tellAll();
      if (isAnswering === false) say(`${tool.name} does not answer.`);
    }
    await Promise.all(config.servers.filter(({ slug }) => slugs.includes(slug)).map(({ slug }) => refresh(slug)));
  }

  return {
    config: () => config,

    open: async () => {
      for (const tool of config.tools) offers.set(tool.slug, offerOf(tool));
      for (const entry of config.servers) {
        offers.set(entry.slug, offerOfServer(entry));
        keepServer(entry.slug, openServer(entry.run));
      }
      return await tellAll();
    },

    tryAll: async () => await tryAgain([...offers.keys()]),

    tryBroken: async () =>
      await tryAgain([...offers.values()].filter(({ isAnswering }) => isAnswering === false).map(({ slug }) => slug)),

    shareServer: async (entry: ServerConfig, server: Server) => {
      keepServer(entry.slug, server);
      try {
        const next = await askServer(entry, server);
        offers.set(entry.slug, offerOfServer(next, true));
        await tellAll();
        keep({ ...config, servers: withAdded(config.servers, next) });
      } catch (error) {
        servers.delete(entry.slug);
        offers.delete(entry.slug);
        throw error;
      }
      return offers.get(entry.slug)?.actions ?? [];
    },

    shareTool: async (tool: ToolConfig, secrets: Config['secrets'], isAnswering: boolean | undefined) => {
      const before = offers.get(tool.slug);
      offers.set(tool.slug, { ...offerOf(tool), isAnswering: isAnswering ?? before?.isAnswering });
      try {
        const announced = await tellAll();
        keep({ ...config, secrets: { ...config.secrets, ...secrets }, tools: withAdded(config.tools, tool) });
        return announced.added.includes(tool.slug);
      } catch (error) {
        if (before) offers.set(tool.slug, before);
        else offers.delete(tool.slug);
        throw error;
      }
    },

    stopSharing: async (slug: string) => {
      const known = [...config.tools, ...config.servers].find((entry) => entry.slug === slug);
      if (!known) return null;
      const others = (entry: { slug: string }) => entry.slug !== slug;
      const server = servers.get(slug);
      servers.delete(slug);
      offers.delete(slug);
      keep({ ...config, tools: config.tools.filter(others), servers: config.servers.filter(others) });
      await tellAll();
      await server?.close();
      return known.name;
    },

    perform: async (job: Job): Promise<Outcome> => {
      const input: Record<string, unknown> = JSON.parse(job.input);
      const isWanted = ({ slug }: { slug: string }) => slug === job.tool;
      const entry = config.servers.find(isWanted);
      const server = servers.get(job.tool);
      const offered = offers.get(job.tool)?.actions.find(({ name }) => name === job.action);
      if (entry && server && offered && Object.hasOwn(entry.names, job.action)) {
        return await server.call(entry.names[job.action], input, offered.level);
      }
      const action = config.tools.find(isWanted)?.actions.find((candidate) => candidate.name === job.action);
      if (!action) return { ok: false, problem: 'The connector does not offer this action.' };
      try {
        const env = { ...process.env, ...config.secrets };
        return await send(requestFor(action, { input, person: job.person, env }), action.level);
      } catch (error) {
        return { ok: false, problem: messageOf(error) };
      }
    },

    close: async () => {
      await Promise.allSettled([...servers.values()].map((server) => server.close()));
    },
  };
}

export type Office = ReturnType<typeof openOffice>;
