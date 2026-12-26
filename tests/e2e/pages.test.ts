import { expect, test } from './demo';

const everyone = [
  '/',
  '/checks',
  '/tools/tickets',
  '/groups',
  '/activity',
  '/connect',
  '/watch',
  '/tools/new',
  '/wishes',
  '/what-we-store',
];
const owner = ['/requests', '/tools/billing', '/usage', '/report/what-can-change'];
const numbers = ['/overview', '/overview/pilot', '/overview/pilot/end', '/report', '/report/what-can-change', '/usage'];
const admin = [
  '/access',
  '/access/not-signed-in',
  '/changes',
  '/wishes',
  '/settings',
  '/welcome',
  '/requests',
  ...numbers,
];

const visits = [
  { name: 'Noor Haddad', paths: everyone },
  { name: 'Selin Kaya', paths: owner },
  { name: 'Jonas Weil', paths: admin },
];

for (const { name, paths } of visits) {
  test(`every page of ${name} works on a phone and a desktop`, async ({ demo }) => {
    const page = await demo.as(name);
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of paths) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const spill = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(spill, `${path} at ${width}`).toBeLessThanOrEqual(0);
      }
    }
  });
}

test('people without the role see nothing of the admin pages', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  await expect(mira.getByRole('link', { name: 'Settings' })).toHaveCount(0);
  await mira.goto('/access');
  await expect(mira.getByRole('main').getByRole('link', { name: /Dock help/ })).toHaveCount(0);
});
