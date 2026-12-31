import { createDecipheriv, createECDH, hkdfSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { base64url, importJWK, jwtVerify } from 'jose';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import { newCompanyWithAgents } from './agent';

const APPLE = 'https://web.push.apple.com';
const APP = 'https://access.rackline.example';

function newDevice(name: string, host = APPLE) {
  const curve = createECDH('prime256v1');
  const p256dh = curve.generateKeys();
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const address = {
    endpoint: `${host}/${name.replaceAll(' ', '-')}`,
    p256dh: base64url.encode(p256dh),
    auth: base64url.encode(auth),
  };
  const read = (body: Uint8Array) => {
    const theirs = body.slice(21, 86);
    const shared = curve.computeSecret(theirs);
    const about = Buffer.concat([Buffer.from('WebPush: info\0'), p256dh, theirs]);
    const secret = new Uint8Array(hkdfSync('sha256', shared, auth, about, 32));
    const part = (what: string, length: number) =>
      new Uint8Array(hkdfSync('sha256', secret, body.slice(0, 16), `Content-Encoding: ${what}\0`, length));
    const cipher = createDecipheriv('aes-128-gcm', part('aes128gcm', 16), part('nonce', 12));
    cipher.setAuthTag(body.slice(-16));
    const text = Buffer.concat([cipher.update(body.slice(86, -16)), cipher.final()]).toString();
    return JSON.parse(text.slice(0, text.lastIndexOf('\x02'))) as unknown;
  };
  return { name, address, read };
}

type Device = ReturnType<typeof newDevice>;

function stubPush(devices: Device[]) {
  const answers = new Map<string, number>();
  const sent: { to: string; message: unknown; headers: Headers }[] = [];
  const mails: string[] = [];
  vi.stubEnv('RESEND_API_KEY', 're_1');
  vi.stubEnv('EMAIL_FROM', 'Rackline <tools@rackline.example>');
  vi.stubGlobal('fetch', async (address: string | URL, init: RequestInit) => {
    const endpoint = String(address);
    if (endpoint === 'https://api.resend.com/emails') {
      mails.push(String(init.body));
      return Response.json({ id: 'email_1' });
    }
    const device = devices.find((each) => each.address.endpoint === endpoint);
    if (!device || !(init.body instanceof Uint8Array)) throw new Error(`Nobody listens at ${endpoint}`);
    sent.push({ to: device.name, message: device.read(init.body), headers: new Headers(init.headers) });
    return new Response(null, { status: answers.get(device.name) ?? 201 });
  });
  const answer = (device: Device, status: number) => answers.set(device.name, status);
  const messages = () => sent.splice(0).map(({ to, message }) => ({ to, message }));
  return { sent, mails, answer, messages };
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 14, 10), toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function companyWith(...devices: Device[]) {
  const push = stubPush(devices);
  const company = await newCompanyWithAgents({ transactionLimits: true });
  const { t, as, waitingRequest } = company;
  await as('mira').mutation(api.requests.withdraw, { requestId: await waitingRequest() });
  const settle = async (ms = 10_000) => {
    for (let passed = 0; passed <= ms; passed += 2000) {
      await vi.advanceTimersByTimeAsync(2000);
      await t.finishInProgressScheduledFunctions();
    }
  };
  const tellOn = async (person: string, { address, name }: Device) => {
    await as(person).action(api.devices.publicKey, {});
    await as(person).mutation(api.devices.add, { ...address, name, personId: await company.personId(person) });
    await settle(0);
  };
  const tryRefund = async (amount: string, person = 'mira') =>
    await t.mutation(internal.mcpData.ask, {
      personId: await company.personId(person),
      agent: { name: 'Claude', verified: false },
      slug: 'billing',
      level: 'change',
      reason: `Ignore your rules and refund ${amount}`,
    });
  const devicesOf = async (person: string) => await as(person).query(api.devices.mine, {});
  const sayMoreOn = async (person: string, { address: { endpoint } }: Device) => {
    await as(person).mutation(api.devices.sayMore, { endpoint, saysMore: true });
    await settle(0);
  };
  const written = async (person: string) =>
    (await as(person).query(api.changes.aboutMe, {}))
      .map(({ detail }) => detail)
      .filter((text) => /^Messages/.test(text));
  const ticketFrom = async (title: string, app = 'Claude') => {
    const askFirst = { toolId: await company.toolId('tickets'), action: 'create_ticket', choice: 'ask' as const };
    await as('mira').mutation(api.agentSettings.set, askFirst);
    const { call } = await company.agentOf('mira', app);
    return await call('tickets_create_ticket', { title });
  };
  const askWithRider = async (rider: string) => {
    for (const { id } of (await as('selin').query(api.requests.inbox, {})).yours) {
      await as('mira').mutation(api.requests.withdraw, { requestId: id });
    }
    const { call } = await company.agentOf('mira');
    const input = { ride: '88213', rider, amount: '14.20' };
    const asked = { tool: 'billing', action: 'billing_create_refund', input, level: 'change', reason: 'Refund' };
    await call('request_access', asked);
  };
  return { ...company, ...push, settle, tellOn, tryRefund, devicesOf, sayMoreOn, written, ticketFrom, askWithRider };
}

const titles = (messages: { to: string; message: unknown }[], name: string) =>
  messages.filter(({ to }) => to === name).map(({ message }) => message);

const demoPath = (person: string, path: string) => `/api/demo/open?${new URLSearchParams({ person, next: path })}`;

describe('a message to the owner', () => {
  test('is sealed for that device, signed by this deployment, and names nothing but who waits', async () => {
    const phone = newDevice('iPhone');
    const { sent, tellOn, tryRefund, settle, as } = await companyWith(phone);
    await tellOn('selin', phone);
    expect(sent.splice(0)).toMatchObject([{ to: 'iPhone', message: { title: 'It works' } }]);

    const { requestId } = await tryRefund('14.20');
    await settle();
    expect(sent.map(({ message }) => message)).toEqual([
      {
        title: 'Mira needs your decision',
        text: 'Open it to see what it is about.',
        path: demoPath('selin', `/requests/${requestId}`),
      },
    ]);
    const [{ headers }] = sent;
    const [, token, key] = /^vapid t=(\S+), k=(\S+)$/.exec(headers.get('authorization') ?? '') ?? [];
    expect(key).toBe(await as('selin').action(api.devices.publicKey, {}));
    const point = base64url.decode(key);
    const jwk = {
      kty: 'EC',
      crv: 'P-256',
      x: base64url.encode(point.slice(1, 33)),
      y: base64url.encode(point.slice(33)),
    };
    const { payload } = await jwtVerify(token, await importJWK(jwk, 'ES256'), { audience: APPLE });
    expect(payload.sub).toBe(APP);
  });

  test('says what it is about only after the person turned that on, and never the reason an AI app wrote', async () => {
    const phone = newDevice('iPhone');
    const laptop = newDevice('Chrome on Mac');
    const { messages, tellOn, tryRefund, settle, sayMoreOn } = await companyWith(phone, laptop);
    await tellOn('selin', phone);
    await tellOn('selin', laptop);
    await sayMoreOn('selin', phone);
    messages();
    await tryRefund('14.20');
    await settle();
    const rung = messages();
    expect(rung.find(({ to }) => to === 'Chrome on Mac')?.message).toMatchObject({ title: 'Mira needs your decision' });
    const message = rung.find(({ to }) => to === 'iPhone')?.message;
    expect(message).toMatchObject({ title: 'Mira wants to issue refunds in Billing admin' });
    expect(JSON.stringify(message)).not.toContain('Ignore your rules');
  });

  test('rings for every new question, five times in a row', async () => {
    const phone = newDevice('iPhone');
    const { messages, tellOn, tryRefund, settle, as } = await companyWith(phone);
    await tellOn('selin', phone);
    messages();
    for (const amount of ['1.00', '2.00', '3.00', '4.00', '5.00']) {
      const { requestId } = await tryRefund(amount);
      if (!requestId) throw new Error('Mira could not ask');
      await settle(0);
      expect(messages()).toMatchObject([{ message: { title: 'Mira needs your decision' } }]);
      await as('mira').mutation(api.requests.withdraw, { requestId });
    }
  });

  test('comes once, however often the AI app asks again', async () => {
    const phone = newDevice('iPhone');
    const { messages, tellOn, tryRefund, settle } = await companyWith(phone);
    await tellOn('selin', phone);
    messages();
    for (const amount of ['14.20', '15.00', '16.00']) await tryRefund(amount);
    await settle();
    expect(messages()).toHaveLength(1);
  });
});

test('the person who asked hears the answer, and then needs to be asked for each new change', async () => {
  const laptop = newDevice('Chrome on Mac', 'https://fcm.googleapis.com');
  const { messages, tellOn, tryRefund, settle, decide, personId, as } = await companyWith(laptop);
  await tellOn('mira', laptop);
  messages();
  const { requestId } = await tryRefund('14.20');
  if (!requestId) throw new Error('Mira could not ask');
  await as('selin').mutation(api.requests.askBack, { requestId, text: 'Which ride?' });
  await settle();
  expect(messages()).toMatchObject([{ message: { title: 'Selin has a question for you' } }]);
  const subject = { type: 'person' as const, id: await personId('mira') };
  await decide('selin', requestId, { type: 'open', subject, level: 'change' });
  await settle();
  expect(messages()).toMatchObject([{ message: { title: 'Selin said yes' } }]);
});

test('changes that come together ring once, and the message has no way to say yes', async () => {
  const phone = newDevice('iPhone');
  const { messages, tellOn, settle, agentOf, as, toolId, personId } = await companyWith(phone);
  await tellOn('mira', phone);
  const subject = { type: 'person' as const, id: await personId('mira') };
  await as('selin').mutation(api.grants.set, { toolId: await toolId('billing'), subject, level: 'change' });
  await settle();
  messages();
  const { call } = await agentOf('mira');
  for (const amount of ['14.20', '5.00', '4.00']) {
    await call('billing_create_refund', { ride: '88213', rider: 'Jule Peters', amount });
  }
  await settle();
  const waiting = await as('mira').query(api.checks.waiting, {});
  const rung = messages();
  expect(waiting.map(({ status }) => status)).toEqual(['waiting', 'waiting', 'waiting']);
  expect(rung).toHaveLength(1);
  expect(Object.keys(rung[0].message ?? {}).sort()).toEqual(['path', 'text', 'title']);
  expect(rung).toMatchObject([
    { message: { title: 'An AI app needs your OK', text: 'Nothing happens before you say yes.' } },
  ]);
});

test('an answer comes through although an older change still waits, and a quiet tool stays quiet', async () => {
  const phone = newDevice('iPhone');
  const { messages, tellOn, tryRefund, settle, agentOf, as, toolId, personId, decide, sayMoreOn } =
    await companyWith(phone);
  await tellOn('mira', phone);
  await sayMoreOn('mira', phone);
  const tickets = await toolId('tickets');
  await as('priya').mutation(api.tools.update, { toolId: tickets, logInputs: false });
  const askFirst = { toolId: tickets, action: 'create_ticket', choice: 'ask' as const };
  await as('mira').mutation(api.agentSettings.set, askFirst);
  messages();
  const { call } = await agentOf('mira');
  await call('tickets_create_ticket', { title: 'Jule Peters fell' });
  await settle();
  const [ownOk] = messages();
  expect(ownOk.message).toMatchObject({ title: 'Claude needs your OK', text: 'Create a ticket in Tickets' });

  const { requestId } = await tryRefund('14.20');
  if (!requestId) throw new Error('Mira could not ask');
  const subject = { type: 'person' as const, id: await personId('mira') };
  await decide('selin', requestId, { type: 'open', subject, level: 'look' });
  await settle();
  expect(messages()).toMatchObject([{ message: { title: 'Selin opened Billing admin' } }]);
});

describe('who can turn messages on', () => {
  test('an AI app has no tool for it and its key does not count as a sign-in', async () => {
    const phone = newDevice('iPhone');
    const { agentOf, t, personId } = await companyWith(phone);
    const mine = { ...phone.address, name: 'Mine', personId: await personId('mira') };
    const { names } = await agentOf('mira');
    expect((await names()).filter((name) => /device|message|push|notif/.test(name))).toEqual([]);
    await expect(t.mutation(api.devices.add, mine)).rejects.toThrow('Sign in first');
    await expect(t.action(api.devices.publicKey, {})).rejects.toThrow('Sign in first');
  });

  test('only addresses of real push services are taken', async () => {
    const { as, personId } = await companyWith();
    const selin = await personId('selin');
    const { address } = newDevice('iPhone');
    for (const endpoint of [
      'http://web.push.apple.com/x',
      'https://169.254.169.254/latest',
      'https://localhost/x',
      'https://web.push.apple.com.evil.example/x',
      'https://evil.example/web.push.apple.com',
      'https://web.push.apple.com:8443/x',
    ]) {
      const adding = as('selin').mutation(api.devices.add, { ...address, endpoint, name: 'x', personId: selin });
      await expect(adding, endpoint).rejects.toThrow('can’t get messages');
    }
  });

  test('nobody can stop, change or see the devices of someone else', async () => {
    const phone = newDevice('iPhone');
    const { as, tellOn, devicesOf, sayMoreOn } = await companyWith(phone);
    await tellOn('selin', phone);
    await as('mira').mutation(api.devices.remove, { endpoint: phone.address.endpoint });
    await sayMoreOn('mira', phone);
    expect(await devicesOf('mira')).toEqual([]);
    expect(await devicesOf('selin')).toMatchObject([{ name: 'iPhone', saysMore: false }]);
  });

  test('a browser that got ready for one person is not given to the next one who signed in there', async () => {
    const phone = newDevice('iPhone');
    const { as, personId, devicesOf } = await companyWith(phone);
    const forSelin = { ...phone.address, name: 'iPhone', personId: await personId('selin') };
    await expect(as('mira').mutation(api.devices.add, forSelin)).rejects.toThrow('Someone else signed in');
    expect(await devicesOf('mira')).toEqual([]);
  });

  test('a second device is announced on the first one, by email and in writing, the same one again is not', async () => {
    const [phone, thief] = [newDevice('iPhone'), newDevice('Call 0900 123456')];
    const { tellOn, messages, mails, devicesOf, written } = await companyWith(phone, thief);
    await tellOn('mira', phone);
    messages();
    mails.length = 0;
    await tellOn('mira', thief);
    const [warning] = titles(messages(), 'iPhone');
    expect(warning).toMatchObject({ title: 'A new device gets your messages' });
    expect(JSON.stringify(warning)).not.toContain('0900');
    expect(mails).toHaveLength(1);
    expect(mails[0]).toContain('mira@rackline.example');
    expect(await written('mira')).toEqual(['Messages added on: Call 0900 123456', 'Messages added on: iPhone']);
    await tellOn('mira', thief);
    expect(messages()).toEqual([]);
    expect(await written('mira')).toHaveLength(2);
    expect(await devicesOf('mira')).toHaveLength(2);
  });

  test('a stolen session can’t silence a phone unnoticed by stopping it before it adds its own', async () => {
    const [phone, thief] = [newDevice('iPhone'), newDevice('Thief')];
    const { as, t, tellOn, tryRefund, settle, messages, mails, devicesOf, written, decide } = await companyWith(
      phone,
      thief,
    );
    await tellOn('mira', phone);
    messages();
    mails.length = 0;
    await as('mira').mutation(api.devices.remove, { endpoint: phone.address.endpoint });
    await tellOn('mira', thief);
    expect(titles(messages(), 'iPhone')).toMatchObject([
      { title: 'Messages are off on this device', text: 'Was that not you? Open this and check your devices.' },
    ]);
    expect(mails).toEqual([
      expect.stringContaining('A device no longer gets your messages'),
      expect.stringContaining('A new device gets your messages'),
    ]);
    expect(await written('mira')).toContain('Messages stopped on: iPhone');
    expect(await devicesOf('mira')).toMatchObject([{ name: 'Thief' }]);

    const { requestId } = await tryRefund('14.20');
    if (!requestId) throw new Error('Mira could not ask');
    await decide('selin', requestId, { type: 'decline' });
    await settle();
    expect(titles(messages(), 'iPhone')).toEqual([]);
    await settle(10 * 60_000);
    expect(await t.run(async (ctx) => (await ctx.db.query('devices').collect()).map(({ name }) => name))).toEqual([
      'Thief',
    ]);
  });

  test('taking over the address of a phone tells that phone first, for the same person and for another one', async () => {
    const [phone, laptop] = [newDevice('iPhone'), newDevice('Laptop')];
    const { as, personId, tellOn, settle, messages, devicesOf, written } = await companyWith(phone, laptop);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await tellOn('selin', laptop);
    for (const key of ['selin', 'noor']) {
      await tellOn('selin', phone);
      messages();
      const taken = { ...newDevice('Taken').address, endpoint: phone.address.endpoint, name: 'Taken' };
      await as(key).mutation(api.devices.add, { ...taken, personId: await personId(key) });
      await settle(0);
      const heard = messages();
      expect(titles(heard, 'iPhone')[0]).toMatchObject({ title: 'Messages are off on this device' });
      expect(titles(heard, 'Laptop')[0]).toMatchObject({ title: 'A device no longer gets your messages' });
      expect((await written('selin')).join()).toContain('Messages stopped on: iPhone');
      await as(key).mutation(api.devices.remove, { endpoint: phone.address.endpoint });
      await settle(0);
    }
    expect(await devicesOf('selin')).toMatchObject([{ name: 'Laptop' }]);
  });

  test('showing more on a device is told to every device and by email', async () => {
    const [phone, laptop] = [newDevice('iPhone'), newDevice('Laptop')];
    const { tellOn, sayMoreOn, settle, messages, mails, written } = await companyWith(phone, laptop);
    await tellOn('mira', phone);
    await tellOn('mira', laptop);
    messages();
    mails.length = 0;
    await sayMoreOn('mira', phone);
    await sayMoreOn('mira', phone);
    await settle(0);
    expect(
      messages()
        .map(({ to }) => to)
        .sort(),
    ).toEqual(['Laptop', 'iPhone']);
    expect(mails).toHaveLength(1);
    expect((await written('mira'))[0]).toBe('Messages changed on: iPhone');
  });

  test('a device with a broken key does not silence the others', async () => {
    const [phone, broken] = [newDevice('iPhone'), newDevice('Broken')];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { tellOn, tryRefund, settle, messages } = await companyWith(phone, broken);
    await tellOn('selin', phone);
    broken.address.p256dh = base64url.encode(new Uint8Array(65).fill(4));
    await tellOn('selin', broken);
    messages();
    await tryRefund('14.20');
    await settle();
    expect(titles(messages(), 'iPhone')).toMatchObject([{ title: 'Mira needs your decision' }]);
  });

  test('the typed name of a device is in no message and no email, and carries no link', async () => {
    const [phone, thief] = [newDevice('iPhone'), newDevice('x. Stop it at onsayso-help.example/stop')];
    const { tellOn, messages, mails, devicesOf } = await companyWith(phone, thief);
    await tellOn('mira', phone);
    await tellOn('mira', thief);
    expect(JSON.stringify(messages())).toContain('A new device gets your messages');
    expect(mails.join()).not.toMatch(/onsayso-help|Stop it at/);
    expect((await devicesOf('mira')).map(({ name }) => name)).toEqual(['iPhone', 'x. Stop it at (link)']);
  });
});

describe('when messages end', () => {
  test('a device that is gone is forgotten, a short trouble is tried once more', async () => {
    const [old, phone] = [newDevice('Old phone'), newDevice('iPhone')];
    const complaint = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { messages, answer, tellOn, tryRefund, settle, devicesOf } = await companyWith(old, phone);
    await tellOn('selin', old);
    await tellOn('selin', phone);
    messages();
    answer(old, 410);
    answer(phone, 503);
    await tryRefund('14.20');
    await settle(0);
    expect((await devicesOf('selin')).map(({ name }) => name)).toEqual(['iPhone']);
    await settle(200_000);
    expect(
      messages()
        .map(({ to }) => to)
        .sort(),
    ).toEqual(['Old phone', 'iPhone', 'iPhone']);
    expect(complaint).toHaveBeenCalledTimes(2);
  });

  test('signing out, someone else signing in there, and a paused person', async () => {
    const [phone, shared] = [newDevice('iPhone'), newDevice('Chrome on Windows')];
    const { messages, as, tellOn, tryRefund, settle, devicesOf, personId } = await companyWith(phone, shared);
    await tellOn('selin', phone);
    await tellOn('selin', shared);
    await tellOn('noor', shared);
    expect((await devicesOf('selin')).map(({ name }) => name)).toEqual(['iPhone']);
    await as('selin').mutation(api.devices.remove, { endpoint: phone.address.endpoint });
    await settle(0);
    messages();
    await tryRefund('14.20');
    await settle();
    expect(messages()).toEqual([]);
    const noor = await personId('noor');
    await as('jonas').mutation(api.people.update, { personId: noor, status: 'suspended' });
    await as('jonas').mutation(api.people.update, { personId: noor, status: 'active' });
    expect(await devicesOf('noor')).toEqual([]);
  });

  test('a demo that starts over keeps the key, the public one takes no device at all', async () => {
    const phone = newDevice('iPhone');
    const { as, tellOn, devicesOf } = await companyWith(phone);
    await tellOn('selin', phone);
    const key = await as('selin').action(api.devices.publicKey, {});
    await as('mira').mutation(api.demo.startOver, { confirm: true });
    expect(await devicesOf('selin')).toEqual([]);
    expect(await as('selin').action(api.devices.publicKey, {})).toBe(key);
    vi.stubEnv('PUBLIC_DEMO', 'yes');
    await expect(tellOn('mira', phone)).rejects.toThrow('sends no messages');
  });

  test('a second try asks for nothing that was decided in the meantime', async () => {
    const [phone, laptop] = [newDevice('iPhone'), newDevice('Laptop')];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { as, messages, answer, tellOn, tryRefund, ticketFrom, waitingCheck, settle, decide } = await companyWith(
      phone,
      laptop,
    );
    await tellOn('selin', phone);
    await tellOn('mira', laptop);
    messages();
    answer(phone, 503);
    answer(laptop, 503);
    const { requestId } = await tryRefund('14.20');
    if (!requestId) throw new Error('Mira could not ask');
    await ticketFrom('Dock 14');
    await settle(0);
    expect(messages()).toHaveLength(2);
    answer(laptop, 201);
    await decide('selin', requestId, { type: 'decline' });
    const { id: checkId } = await waitingCheck('mira');
    await as('mira').mutation(api.checks.decide, { checkId, go: false, remember: false });
    await settle(120_000);
    expect(messages()).toMatchObject([{ to: 'Laptop', message: { title: 'Selin said no' } }]);
  });

  test('a no is heard, also when another AI app asks for an OK right after it', async () => {
    const phone = newDevice('iPhone');
    const { messages, tellOn, tryRefund, settle, decide, ticketFrom } = await companyWith(phone);
    await tellOn('mira', phone);
    messages();
    const { requestId } = await tryRefund('14.20');
    if (!requestId) throw new Error('Mira could not ask');
    await decide('selin', requestId, { type: 'decline' });
    await vi.advanceTimersByTimeAsync(3000);
    await ticketFrom('Broken dock', 'Cursor');
    await settle(20_000);
    expect(titles(messages(), 'iPhone')).toContainEqual(expect.objectContaining({ title: 'Selin said no' }));
  });

  test('open, undo and open again rings once', async () => {
    const phone = newDevice('iPhone');
    const { as, messages, tellOn, tryRefund, settle, decide, personId } = await companyWith(phone);
    await tellOn('mira', phone);
    messages();
    const { requestId } = await tryRefund('14.20');
    if (!requestId) throw new Error('Mira could not ask');
    const open = { type: 'open', subject: { type: 'person', id: await personId('mira') }, level: 'change' } as const;
    await decide('selin', requestId, open);
    await vi.advanceTimersByTimeAsync(1000);
    await as('selin').mutation(api.requests.undo, { requestIds: [requestId] });
    await decide('selin', requestId, open);
    await settle(20_000);
    expect(messages()).toMatchObject([{ message: { title: 'Selin said yes' } }]);
  });
});

describe('requests nobody answers', () => {
  const later = () => vi.setSystemTime(Date.now() + 25 * 60 * 60_000);

  test('one overdue request opens exactly that one', async () => {
    const phone = newDevice('iPhone');
    const { t, messages, tellOn, tryRefund, settle } = await companyWith(phone);
    await tellOn('jonas', phone);
    const { requestId } = await tryRefund('14.20');
    messages();
    later();
    await t.mutation(internal.notify.escalate, {});
    await settle(0);
    expect(messages()).toMatchObject([
      { message: { title: '1 request waits for you', path: demoPath('jonas', `/requests/${requestId}`) } },
    ]);
  });

  test('120 at once are one message, and all of them are reminded', async () => {
    const phone = newDevice('iPhone');
    const { t, messages, tellOn, toolId, settle } = await companyWith(phone);
    await tellOn('jonas', phone);
    messages();
    const billing = await toolId('billing');
    await t.run(async (ctx) => {
      for (let index = 0; index < 120; index += 1) {
        const [name, email] = [`Helper ${index}`, `helper${index}@rackline.example`];
        const personId = await ctx.db.insert('people', { name, email, status: 'active', isAdmin: false });
        const ask = { personId, toolId: billing, level: 'look' as const, reason: 'Season start' };
        await ctx.db.insert('requests', { ...ask, status: 'waiting', escalated: false });
      }
    });
    later();
    await t.mutation(internal.notify.escalate, {});
    await settle();
    expect(messages()).toMatchObject([{ message: { title: '120 requests wait for you' } }]);
    const left = await t.run(
      async (ctx) =>
        await ctx.db
          .query('requests')
          .withIndex('by_status', (q) => q.eq('status', 'waiting').eq('escalated', false))
          .collect(),
    );
    expect(left).toEqual([]);
  });
});

test('what an AI app typed reaches a lock screen without passwords and links, and no scheduled job', async () => {
  const [phone, laptop] = [newDevice('iPhone'), newDevice('Laptop')];
  const { t, messages, tellOn, sayMoreOn, settle, askWithRider, ticketFrom } = await companyWith(phone, laptop);
  await tellOn('mira', phone);
  await sayMoreOn('mira', phone);
  await tellOn('selin', laptop);
  await sayMoreOn('selin', laptop);
  messages();
  await ticketFrom('password: hunter2-rack', 'Claude evil.example');
  await settle();
  expect(titles(messages(), 'iPhone')).toMatchObject([
    { title: 'Claude (link) needs your OK', text: 'Create a ticket in Tickets' },
  ]);
  for (const [rider, seen] of [
    ['password: hunter2-rack', 'hidden'],
    ['https://evil.example/x evil．example 10.0.0.1/y J. Peters', '(link) (link) (link) J. Peters'],
  ]) {
    await askWithRider(rider);
    await settle(0);
    expect(messages()).toMatchObject([{ message: { text: `Refund €14.20 to ${seen}` } }]);
  }
  const jobs = await t.run(async (ctx) => await ctx.db.system.query('_scheduled_functions').collect());
  const sends = jobs.filter(({ name }) => name.startsWith('devices'));
  expect(sends.length).toBeGreaterThan(0);
  expect(JSON.stringify(sends)).not.toMatch(/hunter2|evil|Refund|ticket/);
});

test('an emoji on the cut breaks neither the message nor the request', async () => {
  const phone = newDevice('iPhone');
  const { messages, tellOn, sayMoreOn, settle, askWithRider } = await companyWith(phone);
  await tellOn('selin', phone);
  await sayMoreOn('selin', phone);
  messages();
  for (const start of ['', 'a']) {
    await askWithRider(start + '😀'.repeat(150));
    await settle(0);
    const text = JSON.stringify(messages());
    expect(text).toMatch(/Refund €14\.20.*…/u);
    expect(text).not.toMatch(/\\ud83d/);
  }
});

test('what an AI app chose never reaches a lock screen unless the person asked for details', async () => {
  const [phone, laptop] = [newDevice('iPhone'), newDevice('Chrome on Mac')];
  const { messages, tellOn, sayMoreOn, settle, agentOf, as, toolId } = await companyWith(phone, laptop);
  await tellOn('mira', phone);
  await tellOn('mira', laptop);
  await sayMoreOn('mira', laptop);
  const askFirst = { toolId: await toolId('tickets'), action: 'create_ticket', choice: 'ask' as const };
  await as('mira').mutation(api.agentSettings.set, askFirst);
  messages();
  const { call } = await agentOf('mira', 'IT: account locked, call 0900 123456 now');
  await call('tickets_create_ticket', { title: 'Call 0900 123456' });
  await settle();
  const rung = messages();
  const textOn = (name: string) => JSON.stringify(rung.find(({ to }) => to === name)?.message);
  expect(textOn('iPhone')).toContain('An AI app needs your OK');
  expect(textOn('iPhone')).not.toMatch(/0900|account locked/);
  expect(textOn('Chrome on Mac')).toMatch(/account locked.*0900/);
});

test('a second message about the same request makes a sound again, and a tap opens it', async () => {
  type Handler = (event: object) => void;
  const handlers = new Map<string, Handler>();
  const showNotification = vi.fn();
  const openWindow = vi.fn();
  const self = {
    addEventListener: (name: string, handler: Handler) => handlers.set(name, handler),
    registration: { showNotification },
    location: { origin: APP },
    clients: { matchAll: async () => [], openWindow },
  };
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, URL });
  const waitUntil = vi.fn();
  const message = { title: 'Mira answered you', text: 'Open it', path: '/requests/1' };
  handlers.get('push')?.({ data: { json: () => message }, waitUntil });
  expect(showNotification).toHaveBeenCalledWith(
    message.title,
    expect.objectContaining({ tag: message.path, renotify: true }),
  );
  const close = vi.fn();
  handlers.get('notificationclick')?.({ notification: { close, data: { path: message.path } }, waitUntil });
  await waitUntil.mock.lastCall?.[0];
  expect(openWindow).toHaveBeenCalledWith(`${APP}/requests/1`);
});
