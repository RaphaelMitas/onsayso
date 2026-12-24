import type { PublicHttpAction } from 'convex/server';
import { z } from 'zod';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import type { ActionCtx } from './_generated/server';
import { httpAction } from './_generated/server';
import { hashOf } from './lib/secrets';

const no = (status: number, error: string) => Response.json({ error }, { status });

function forTool<Body>(
  body: z.ZodType<Body>,
  answer: (ctx: ActionCtx, toolId: Id<'tools'>, body: Body) => Promise<Response>,
): PublicHttpAction {
  return httpAction(async (ctx, request) => {
    const [, key] = /^Bearer +(klt_\S+)$/i.exec(request.headers.get('Authorization') ?? '') ?? [];
    const toolId = key && (await ctx.runQuery(internal.tickets.toolWithKey, { hash: await hashOf(key) }));
    if (!toolId) return no(401, 'This tool key is not valid.');
    const parsed = body.safeParse(await request.json().catch(() => null));
    return parsed.success ? await answer(ctx, toolId, parsed.data) : no(400, 'The request is not complete.');
  });
}

export const redeem: PublicHttpAction = forTool(z.object({ ticket: z.string() }), async (ctx, toolId, { ticket }) => {
  const visitor = await ctx.runMutation(internal.tickets.redeem, { toolId, hash: await hashOf(ticket) });
  return visitor ? Response.json(visitor) : no(403, 'This ticket is used up, too old or not for this tool.');
});

export const check: PublicHttpAction = forTool(z.object({ email: z.string() }), async (ctx, toolId, { email }) =>
  Response.json({ level: await ctx.runQuery(internal.tickets.levelFor, { toolId, email }) }),
);
