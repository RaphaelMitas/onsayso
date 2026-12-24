import { v } from 'convex/values';
import { query } from './_generated/server';
import { accessOf, activePeople, grantsFor, groupsOf, levelIn, newRoster } from './lib/access';
import { nameOf, personCard, reason, subjectCard } from './lib/present';
import { refuse } from './lib/refuse';
import { requireAdmin, requirePerson, runsTool } from './lib/viewer';
import { subject } from './schema';
import { visibleTools } from './tools';

const RESULTS = 8;

export const find = query({
  args: { text: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const text = args.text.trim().toLowerCase();
    const matches = (name: string) => name.toLowerCase().includes(text);
    const roster = await newRoster(ctx);
    const groups = await ctx.db
      .query('groups')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .take(1000);
    const people = text ? (await activePeople(ctx)).filter((person) => matches(person.name)).slice(0, RESULTS) : [];
    return {
      groups: await Promise.all(
        groups
          .filter((group) => matches(group.name))
          .slice(0, text ? RESULTS : 50)
          .map((group) => subjectCard(ctx, { type: 'group', id: group._id }, roster)),
      ),
      everyone: matches('Everyone') ? await subjectCard(ctx, { type: 'everyone' }, roster) : null,
      people: people.map(personCard),
      tools: text
        ? (await visibleTools(ctx))
            .filter((tool) => matches(tool.name))
            .slice(0, RESULTS)
            .map((tool) => ({ slug: tool.slug, name: tool.name }))
        : [],
    };
  },
});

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
