import type { FunctionArgs, FunctionReturnType } from 'convex/server';
import type { api } from '../convex/_generated/api.js';
import type { Outcome } from '../convex/lib/outcome.ts';
import type { Config, ServerConfig, ToolConfig } from './config.ts';
import { offerOf } from './config.ts';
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

const MAX_OFFERED = 900_000;

const withAdded = <T extends { slug: string }>(list: T[], next: T) => [
  ...list.filter(({ slug }) => slug !== next.slug),
  next,
];

const offerOfServer = ({ slug, name, description, actions }: ServerConfig) => ({ slug, name, description, actions });

export function openOffice({ config: first, announce, save, say }: Way) {
  let config = first;
  let last: Promise<unknown> = Promise.resolve();
  const servers = new Map<string, Server>();

  function change(update = (known: Config) => known) {
    const next = last.then(async () => {
      const wanted = update(config);
      const offers = [...wanted.tools.map(offerOf), ...wanted.servers.map(offerOfServer)];
      if (Buffer.byteLength(JSON.stringify(offers)) > MAX_OFFERED) {
        throw new Error('That is more than one computer can share. Share less, or use a second computer.');
      }
      const told = await announce(offers);
      if (wanted !== config) save(wanted);
      config = wanted;
      return told;
    });
    last = next.catch(() => {});
    return next;
  }

  async function askServer({ names: known }: ServerConfig, server: Server) {
    const { tools } = await server.list();
    const names = namesFor(
      tools.map(({ name }) => name),
      known,
    );
    return { names, actions: actionsFrom(tools, names) };
  }

  function keepServer(slug: string, server: Server) {
    server.watch(() => void refresh(slug));
    servers.set(slug, server);
  }

  async function refresh(slug: string) {
    const entry = config.servers.find((candidate) => candidate.slug === slug);
    const server = servers.get(slug);
    if (!entry || !server) return;
    try {
      const now = await askServer(entry, server);
      const isSame = JSON.stringify(now) === JSON.stringify({ names: entry.names, actions: entry.actions });
      if (isSame || servers.get(slug) !== server) return;
      await change((known) => ({
        ...known,
        servers: known.servers.map((each) => (each.slug === slug ? { ...each, ...now } : each)),
      }));
      say(`${entry.name} changed what it can do. New and changed actions are off until someone looks.`);
    } catch (error) {
      if (servers.get(slug) === server) say(`${entry.name}: ${messageOf(error)}`);
    }
  }

  return {
    config: () => config,

    open: async () => {
      for (const { slug, run } of config.servers) keepServer(slug, openServer(run));
      return await change();
    },

    refreshAll: async () => void (await Promise.all(config.servers.map(({ slug }) => refresh(slug)))),

    shareServer: async (entry: ServerConfig, server: Server) => {
      const next = { ...entry, ...(await askServer(entry, server)) };
      await change((known) => ({ ...known, servers: withAdded(known.servers, next) }));
      keepServer(entry.slug, server);
    },

    shareTool: async (tool: ToolConfig, secrets: Config['secrets']) => {
      const { added } = await change((known) => ({
        ...known,
        secrets: { ...known.secrets, ...secrets },
        tools: withAdded(known.tools, tool),
      }));
      return added.includes(tool.slug);
    },

    stopSharing: async (slug: string) => {
      const others = (entry: { slug: string }) => entry.slug !== slug;
      const server = servers.get(slug);
      servers.delete(slug);
      await change((known) => ({
        ...known,
        tools: known.tools.filter(others),
        servers: known.servers.filter(others),
      }));
      await server?.close();
    },

    perform: async (job: Job): Promise<Outcome> => {
      const input: Record<string, unknown> = JSON.parse(job.input);
      const isWanted = ({ slug }: { slug: string }) => slug === job.tool;
      const entry = config.servers.find(isWanted);
      const server = servers.get(job.tool);
      const offered = entry?.actions.find(({ name }) => name === job.action);
      if (entry && server && offered && Object.hasOwn(entry.names, job.action)) {
        return await server.call(entry.names[job.action], input, offered.level);
      }
      const action = config.tools.find(isWanted)?.actions.find((candidate) => candidate.name === job.action);
      if (!action) return { ok: false, problem: 'The office computer does not offer this action.' };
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
