import { describe, expect, test } from 'vitest';
import { api } from '@/convex/_generated/api';
import { newCompanyWithAgents } from './agent';

describe('opening a tool in the browser', () => {
  test('a ticket works once, for its own tool, and is recorded', async () => {
    const { as, toolId, post, lastCalls } = await newCompanyWithAgents();
    const rider = await toolId('rider');
    const { key } = await as('lena').action(api.tickets.createToolKey, { toolId: rider });
    const { key: otherKey } = await as('priya').action(api.tickets.createToolKey, { toolId: await toolId('tickets') });
    const { url } = await as('mira').action(api.tickets.open, { toolId: rider });
    const ticket = new URL(url).searchParams.get('ticket');
    expect(url).toContain('https://access.rackline.example/sample/rider?ticket=');
    expect((await lastCalls())[0]).toMatchObject({ actionTitle: 'Opened in the browser', door: 'browser' });

    expect((await post('/access/redeem', { ticket })).status).toBe(401);
    expect((await post('/access/redeem', { ticket }, otherKey)).status).toBe(403);
    const visit = await post('/access/redeem', { ticket }, key);
    expect(await visit.json()).toEqual({
      person: { email: 'mira@rackline.example', name: 'Mira Adler' },
      level: 'change',
    });
    expect((await post('/access/redeem', { ticket }, key)).status).toBe(403);
  });

  test('a tool key only answers for its own tool, and access that closes shows at once', async () => {
    const { as, toolId, groupId, post } = await newCompanyWithAgents();
    const rider = await toolId('rider');
    const { key } = await as('lena').action(api.tickets.createToolKey, { toolId: rider });
    const levelOf = async (email: string, withKey = key) =>
      (await (await post('/access/check', { email }, withKey)).json()).level;
    expect(await levelOf('Mira@Rackline.example')).toBe('change');
    expect(await levelOf('selin@rackline.example')).toBeNull();
    expect(await levelOf('nobody@rackline.example')).toBeNull();
    await as('lena').mutation(api.grants.set, {
      toolId: rider,
      subject: { type: 'group', id: await groupId('Support') },
      level: null,
    });
    expect(await levelOf('mira@rackline.example')).toBeNull();
    await as('lena').action(api.tickets.createToolKey, { toolId: rider });
    expect((await post('/access/check', { email: 'lena@rackline.example' }, key)).status).toBe(401);
  });

  test('locked tools give no ticket, and only owners and admins make tool keys', async () => {
    const { as, toolId } = await newCompanyWithAgents();
    const billing = await toolId('billing');
    await expect(as('mira').action(api.tickets.open, { toolId: billing })).rejects.toThrow('not open for you');
    await expect(as('mira').action(api.tickets.createToolKey, { toolId: billing })).rejects.toThrow('Only the owner');
  });

  test('an old ticket is worthless', async () => {
    const { t, as, toolId, post } = await newCompanyWithAgents();
    const rider = await toolId('rider');
    const { key } = await as('lena').action(api.tickets.createToolKey, { toolId: rider });
    const { url } = await as('mira').action(api.tickets.open, { toolId: rider });
    await t.run(async (ctx) => {
      for (const { _id } of await ctx.db.query('tickets').take(5)) await ctx.db.patch('tickets', _id, { expiresAt: 1 });
    });
    expect((await post('/access/redeem', { ticket: new URL(url).searchParams.get('ticket') }, key)).status).toBe(403);
  });
});

describe('sample pages', () => {
  test('a session shows the page until access closes, and changes need change access', async () => {
    const { as, toolId, personId, actionId, lastCalls } = await newCompanyWithAgents();
    const stock = await toolId('stock');
    const enter = async (person: string) => {
      const { url } = await as(person).action(api.tickets.open, { toolId: stock });
      const ticket = new URL(url).searchParams.get('ticket') ?? '';
      expect(await as(person).action(api.samples.enter, { slug: 'rider', ticket })).toBeNull();
      const opened = await as(person).action(api.samples.enter, { slug: 'stock', ticket });
      expect(await as(person).action(api.samples.enter, { slug: 'stock', ticket })).toBeNull();
      if (!opened) throw new Error('The ticket did not work');
      return { slug: 'stock', session: opened.session };
    };
    const book = { actionId: await actionId('stock', 'book_part'), input: '{"part":"Brake cable","amount":-2}' };
    const omar = await enter('omar');
    const tomasz = await enter('tomasz');
    expect(await as('omar').query(api.samples.page, omar)).toMatchObject({ level: 'look', actions: [] });
    expect(await as('omar').mutation(api.samples.act, { ...omar, ...book })).toMatchObject({ ok: false });
    expect(await as('tomasz').mutation(api.samples.act, { ...tomasz, ...book })).toEqual({
      ok: true,
      text: 'Brake cable: 40 left.',
    });
    expect((await lastCalls())[0]).toMatchObject({ door: 'browser', status: 'done' });
    await as('tomasz').mutation(api.grants.set, {
      toolId: stock,
      subject: { type: 'person', id: await personId('omar') },
      level: null,
    });
    expect(await as('omar').query(api.samples.page, omar)).toBeNull();
  });
});
