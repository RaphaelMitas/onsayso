import { z } from 'zod';
import { maskedInput } from '../convex/lib/mask.ts';
import { FIELD } from './send.ts';

const inputSchema = z.strictObject({
  properties: z.record(z.string(), z.record(z.string(), z.json())),
  required: z.array(z.string()).default([]),
});

export const actionSchema = z
  .strictObject({
    name: z.string(),
    title: z.string(),
    description: z.string(),
    level: z.enum(['look', 'change']),
    input: inputSchema,
    method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
    url: z.string().regex(/^https?:\/\/[^/{}?#@]+([/?]|$)/, 'Use a full address, with {fields} only after the host.'),
    body: z.json().optional(),
    headersFromEnv: z.record(z.string(), z.string()).default({}),
    example: z.record(z.string(), z.json()).optional(),
  })
  .superRefine((action, ctx) => {
    for (const field of fieldsIn(action)) {
      if (!(field in action.input.properties)) {
        ctx.addIssue({ code: 'custom', message: `{${field}} is not in the input.` });
      }
    }
  });

export const runSchema = z.union([
  z.object({
    command: z.string().min(1),
    args: z.array(z.string()).default([]),
    env: z.record(z.string(), z.coerce.string()).default({}),
    cwd: z.string().optional(),
  }),
  z.object({
    url: z.url({ protocol: /^https?$/ }),
    headers: z.record(z.string(), z.coerce.string()).default({}),
  }),
]);

const configSchema = z.strictObject({
  url: z.url().optional(),
  key: z.string().optional(),
  secrets: z.record(z.string(), z.string()).default({}),
  tools: z
    .array(
      z.strictObject({
        slug: z.string(),
        name: z.string(),
        description: z.string(),
        webUrl: z.url({ protocol: /^https?$/ }).optional(),
        actions: z.array(actionSchema),
      }),
    )
    .default([]),
  servers: z
    .array(
      z.strictObject({
        slug: z.string(),
        name: z.string(),
        description: z.string(),
        run: runSchema,
        names: z.record(z.string(), z.string()).default({}),
        actions: z
          .array(
            z.strictObject({
              name: z.string(),
              title: z.string(),
              description: z.string(),
              level: z.enum(['look', 'change']),
              inputSchema: z.string(),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
});

export type ActionConfig = z.infer<typeof actionSchema>;
export type Config = z.infer<typeof configSchema>;
export type ToolConfig = Config['tools'][number];
export type ServerConfig = Config['servers'][number];
export type Run = z.infer<typeof runSchema>;

export function fieldsIn({ url, body }: { url: string; body?: unknown }) {
  return [...`${url}${JSON.stringify(body) ?? ''}`.matchAll(FIELD)].map(([, field]) => field);
}

export function readConfig(raw: unknown): Config {
  const parsed = configSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`The connector config is not right.\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

export function onlyHere({ url, key, secrets, tools }: Config) {
  const needed = tools.flatMap(({ actions }) => actions.flatMap(({ headersFromEnv }) => Object.values(headersFromEnv)));
  const missing = needed.filter((variable) => !(variable in secrets));
  return [...new Set([...(url ? [] : ['CONVEX_URL']), ...(key ? [] : ['CONNECTOR_KEY']), ...missing])];
}

function withExamples({ level, input, example = {} }: ActionConfig) {
  if (level !== 'look') return input;
  const harmless = maskedInput(example);
  const properties = Object.entries(input.properties).map(([name, property]) => {
    const isShown = name in example && harmless[name] === example[name];
    return [name, isShown ? { ...property, examples: [example[name]] } : property];
  });
  return { ...input, properties: Object.fromEntries(properties) };
}

export const offerOf = ({ actions, ...tool }: ToolConfig) => ({
  ...tool,
  actions: actions.map((action) => ({
    name: action.name,
    title: action.title,
    description: action.description,
    level: action.level,
    inputSchema: JSON.stringify({ type: 'object', additionalProperties: false, ...withExamples(action) }),
  })),
});

export const offersOf = (raw: unknown) => readConfig(raw).tools.map(offerOf);
