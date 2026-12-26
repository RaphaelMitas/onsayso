import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { activePeople } from './lib/access';
import { countsOf, endingsIn, enoughDid, halfAnsweredWithin, reached } from './lib/counts';
import { monthBefore, showsNumbers, usageIn } from './lib/months';
import { nextStep } from './lib/nextStep';
import { changeRules, stuckRequests, whoMayChange, withoutOwner } from './lib/oversight';
import { loadSettings, saveSettings } from './lib/settings';
import { MIN_PEOPLE_FOR_DETAILS } from './lib/usage';
import { log, requireAdmin, requirePerson, runsTool } from './lib/viewer';
import { visibleTools } from './tools';
import { seesAllNumbers } from './usage';

const MONTHS = 3;
const MAX_STATEMENT = 120;

export const quarter = query({
  args: { latest: v.string() },
  handler: async (ctx, { latest }) => {
    const person = await requirePerson(ctx);
    if (!(await seesAllNumbers(ctx, person))) return null;
    const settings = await loadSettings(ctx);
    const total = (await activePeople(ctx)).length;
    const names = Array.from({ length: MONTHS }, (_, index) => monthBefore(latest, MONTHS - 1 - index));
    const counted = await Promise.all(
      names.map(async (month) => ({ month, counts: await countsOf(ctx, month), usage: await usageIn(ctx, month) })),
    );
    const months = counted.map(({ month, counts, usage }) => ({
      month,
      people: reached(counts.get('people.agent'), total),
      uses: enoughDid(counts, 'agent')
        ? usage.filter(showsNumbers).reduce((sum, row) => sum + row.uses - (row.agents.Browser ?? 0), 0)
        : null,
      changes: endingsIn([counts]),
    }));
    const fullMonth = months[MONTHS - 2];
    const headline = fullMonth.people ? fullMonth : months[MONTHS - 1];
    const all = counted.map(({ counts }) => counts);
    const answered = halfAnsweredWithin(all);
    const changes = endingsIn(all);
    const { tools: ownerless } = await withoutOwner(ctx);
    const open = (await visibleTools(ctx)).length;
    return {
      minPeople: MIN_PEOPLE_FOR_DETAILS,
      companyName: settings.companyName,
      since: counted.find(({ counts }) => counts.size > 0)?.month ?? null,
      months,
      people: headline.people && { month: headline.month, ...headline.people },
      tools: { open, withOwner: open - ownerless.length },
      answered,
      changes,
      canChange: await changeRules(ctx),
      before: settings.requestTimeBefore ?? null,
      canEdit: person.isAdmin,
      next: nextStep({
        people: headline.people,
        answered,
        changes,
        toolsWithoutOwner: ownerless.length,
        stuck: await stuckRequests(ctx),
        hasNumbers: all.some((counts) => counts.size > 0),
      }),
    };
  },
});

export const saveBefore = mutation({
  args: { text: v.string() },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const text = args.text.trim().slice(0, MAX_STATEMENT);
    const { requestTimeBefore: was } = await loadSettings(ctx);
    await saveSettings(ctx, { requestTimeBefore: text || undefined });
    const detail = `How long a request took before: "${was ?? 'nothing'}", now "${text || 'nothing'}"`;
    await log(ctx, { kind: 'settings.changed', actorId: admin._id, detail });
  },
});

export const whatCanChange = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const tools = (await visibleTools(ctx)).filter((tool) => runsTool(person, tool));
    if (!person.isAdmin && tools.length === 0) return null;
    return {
      companyName: (await loadSettings(ctx)).companyName,
      isEverything: person.isAdmin,
      tools: await whoMayChange(ctx, tools),
    };
  },
});
