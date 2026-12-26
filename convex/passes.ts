import { v } from 'convex/values';
import { mutation } from './_generated/server';
import { passFrom } from './lib/passes';
import { refuse } from './lib/refuse';
import { canDecide, log, requirePerson, standsInFor } from './lib/viewer';
import { answerTakenBack } from './notify';

export const takeBack = mutation({
  args: { requestId: v.id('requests') },
  handler: async (ctx, { requestId }) => {
    const actor = await requirePerson(ctx);
    const request = (await ctx.db.get('requests', requestId)) ?? refuse('This request no longer exists.');
    const tool = (await ctx.db.get('tools', request.toolId)) ?? refuse('This tool no longer exists.');
    const person = (await ctx.db.get('people', request.personId)) ?? refuse('This person no longer exists.');
    if (!(await canDecide(ctx, actor, { request, tool })))
      refuse('Only the owner of this tool or an admin can do this.');
    const pass = await passFrom(ctx, requestId);
    if (!pass) refuse('This was already taken back.');
    if (pass.usedAt !== undefined) refuse('This was already used.');
    const action = await ctx.db.get('actions', pass.actionId);
    await ctx.db.delete('passes', pass._id);
    await ctx.db.patch('requests', requestId, { takenBack: { by: actor._id, at: Date.now() } });
    const owner = await standsInFor(ctx, actor, { request, tool });
    await log(ctx, {
      kind: 'access.closed',
      actorId: actor._id,
      personId: person._id,
      toolId: tool._id,
      detail: `${owner ? `For ${owner.name}: ` : ''}Took back “${action?.title}” for ${person.name} before it was used`,
    });
    await answerTakenBack(ctx, requestId, actor);
  },
});
