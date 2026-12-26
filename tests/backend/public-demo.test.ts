import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import { newCompanyWithAgents } from './agent';
import { newCompany } from './company';

const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function touched(isPublic: boolean) {
  vi.stubEnv('PUBLIC_DEMO', isPublic ? 'yes' : undefined);
  const company = await newCompany();
  vi.setSystemTime(Date.now() + MINUTE);
  await company.as('jonas').mutation(api.groups.create, { name: 'Night shift' });
  const isThere = async () =>
    (await company.as('jonas').query(api.groups.list, {})).some(({ name }) => name === 'Night shift');
  const tidyAfter = async (minutes: number) => {
    vi.setSystemTime(Date.now() + minutes * MINUTE);
    await company.t.mutation(internal.demo.tidyUp, {});
  };
  return { ...company, isThere, tidyAfter };
}

test('a public demo goes back to its start once nobody has touched it for a while', async () => {
  const { isThere, tidyAfter } = await touched(true);
  await tidyAfter(5);
  expect(await isThere()).toBe(true);
  await tidyAfter(20);
  expect(await isThere()).toBe(false);
});

test('a demo on your own computer keeps what you did', async () => {
  const { isThere, tidyAfter } = await touched(false);
  await tidyAfter(600);
  expect(await isThere()).toBe(true);
});

test('a public demo says so and slows down when too much happens', async () => {
  const { t, as } = await touched(true);
  expect(await t.query(api.settings.company, {})).toMatchObject({ isDemo: true, isPublicDemo: true });
  for (let time = 0; time < 5; time += 1) await as('mira').mutation(api.demo.startOver, { confirm: true });
  await expect(as('mira').mutation(api.demo.startOver, { confirm: true })).rejects.toThrow('Many people are trying');
});

test('a public demo has no office, so the dock console answers by itself', async () => {
  vi.stubEnv('PUBLIC_DEMO', 'yes');
  const { as, agentOf, waitingCheck, runScheduled } = await newCompanyWithAgents();
  const { call } = await agentOf('tomasz');
  expect((await call('dock_dock_status', { dock: '14' })).text).toContain('offline');
  await call('dock_restart_dock', { dock: '14' });
  await as('tomasz').mutation(api.checks.decide, {
    checkId: (await waitingCheck('tomasz')).id,
    go: true,
    remember: false,
  });
  await runScheduled();
  expect((await call('dock_dock_status', { dock: '14' })).text).toContain('online');
});
