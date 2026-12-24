import { v } from 'convex/values';
import { query } from './_generated/server';
import { accessOf, grantsFor, groupsOf, levelIn, newRoster } from './lib/access';
import { nameOf, personCard, reason, subjectCard } from './lib/present';
import { refuse } from './lib/refuse';
import { requireAdmin, requirePerson, runsTool } from './lib/viewer';
import { subject } from './schema';
import { visibleTools } from './tools';

export const sheet = query({
  args: { subject },
  handler: async (ctx, { subject: who }) => {
    const viewer = await requirePerson(ctx);
    const tools = (await visibleTools(ctx)).filter((tool) => runsTool(viewer, tool));
    const direct = new Map((await grantsFor(ctx, who)).map((grant) => [grant.toolId, grant.level]));
    const person = who.type === 'person' ? await ctx.db.get('people', who.id) : null;
    const everyone = new Map((await grantsFor(ctx, { type: 'everyone' })).map((grant) => [grant.toolId, grant.level]));
    const access = person ? await accessOf(ctx, person) : null;
    const rows = tools.map(async (tool) => {
      const everyoneLevel = everyone.get(tool._id);
      const elsewhere = access
        ? (access.get(tool._id) ?? [])
            .filter((path) => path.subject.type !== 'person')
            .map((path) => ({ name: path.label, level: path.level }))
        : who.type === 'group' && everyoneLevel
          ? [{ name: 'Everyone', level: everyoneLevel }]
          : [];
      return {
        toolId: tool._id,
        slug: tool.slug,
        name: tool.name,
        owner: await nameOf(ctx, tool.ownerId),
        allowGroups: tool.allowGroups,
        level: direct.get(tool._id) ?? null,
        elsewhere,
      };
    });
    return {
      ...(await subjectCard(ctx, who, await newRoster(ctx))),
      tools: (await Promise.all(rows)).sort((a, b) => a.name.localeCompare(b.name)),
    };
  },
});

export const explain = query({
  args: { personId: v.id('people') },
  handler: async (ctx, { personId }) => {
    const viewer = await requirePerson(ctx);
    if (viewer._id !== personId) await requireAdmin(ctx);
    const person = (await ctx.db.get('people', personId)) ?? refuse('This person no longer exists.');
    const access = await accessOf(ctx, person);
    const tools = (await visibleTools(ctx)).filter((tool) => access.has(tool._id));
    return {
      person: personCard(person),
      groups: (await groupsOf(ctx, personId)).map(({ group, included }) => ({
        id: group._id,
        name: group.name,
        source: group.source,
        included: included ?? null,
      })),
      tools: await Promise.all(
        tools.map(async (tool) => {
          const paths = access.get(tool._id) ?? [];
          return {
            id: tool._id,
            slug: tool.slug,
            name: tool.name,
            level: levelIn(paths),
            reasons: await Promise.all(paths.map((path) => reason(ctx, path))),
          };
        }),
      ),
    };
  },
});
