import { z } from 'zod';

const inputSchema = z.strictObject({
  properties: z.record(z.string(), z.record(z.string(), z.json())),
  required: z.array(z.string()).default([]),
});

const actionSchema = z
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
  })
  .superRefine(({ input, url, body }, ctx) => {
    for (const [, field] of `${url}${JSON.stringify(body) ?? ''}`.matchAll(/\{(\w+)\}/g)) {
      if (!(field in input.properties)) ctx.addIssue({ code: 'custom', message: `{${field}} is not in the input.` });
    }
  });

const configSchema = z.strictObject({
  tools: z.array(
    z.strictObject({
      slug: z.string(),
      name: z.string(),
      description: z.string(),
      webUrl: z.url({ protocol: /^https?$/ }).optional(),
      actions: z.array(actionSchema),
    }),
  ),
});

export type ActionConfig = z.infer<typeof actionSchema>;
export type Config = z.infer<typeof configSchema>;

export function readConfig(raw: unknown): Config {
  const parsed = configSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`The connector config is not right.\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

export function offersOf(raw: unknown) {
  return readConfig(raw).tools.map(({ actions, ...tool }) => ({
    ...tool,
    actions: actions.map(({ name, title, description, level, input }) => ({
      name,
      title,
      description,
      level,
      inputSchema: JSON.stringify({ type: 'object', additionalProperties: false, ...input }),
    })),
  }));
}
