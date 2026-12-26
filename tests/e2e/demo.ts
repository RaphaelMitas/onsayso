import type { Browser, Page } from '@playwright/test';
import { test as base, expect } from '@playwright/test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const problemsOf = (page: Page) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  return problems;
};

async function playAs(browser: Browser, name: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name }).click();
  await expect(page.getByRole('heading', { name: 'Tools', exact: true })).toBeVisible();
  return page;
}

async function connectAgent(page: Page, name: string) {
  await page.goto('/connect');
  await page.getByRole('button', { name: 'Create key' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').fill(name);
  await dialog.getByRole('button', { name: 'Create key' }).click();
  const key =
    (await dialog
      .getByText(/^kl_\S+$/)
      .first()
      .textContent()) ?? '';
  await dialog.getByRole('button', { name: 'Done' }).click();
  const address =
    (await page
      .getByText(/\/mcp$/)
      .first()
      .textContent()) ?? '';
  const client = new Client({ name: 'e2e', version: '1' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(address), {
      requestInit: { headers: { Authorization: `Bearer ${key}` } },
    }),
  );
  const call = async (tool: string, input: Record<string, unknown> = {}) => {
    const { content } = await client.callTool({ name: tool, arguments: input });
    return content.map((part) => (part.type === 'text' ? part.text : '')).join('\n');
  };
  const tools = async () => (await client.listTools()).tools.map((tool) => tool.name);
  return { call, tools };
}

type Demo = { as: (name: string) => Promise<Page>; connectAgent: typeof connectAgent };

export const test = base.extend<{ demo: Demo }>({
  demo: async ({ browser }, provide) => {
    const pages: { page: Page; problems: string[] }[] = [];
    const as = async (name: string) => {
      const page = await playAs(browser, name);
      pages.push({ page, problems: problemsOf(page) });
      return page;
    };
    const starter = await as('Jonas Weil');
    await starter.getByRole('button', { name: /start (the demo )?over/i }).click();
    await starter.getByRole('dialog').getByRole('button', { name: 'Start over' }).click();
    await expect(starter.getByRole('region', { name: 'Notifications' })).toContainText('The demo is back at the start');
    await provide({ as, connectAgent });
    for (const { page, problems } of pages) {
      expect(problems).toEqual([]);
      await page.context().close();
    }
  },
});

export { expect };

export const linkIn = (text: string, path: string) => {
  const found = new RegExp(`http://localhost:\\d+(/${path}/\\w+)`).exec(text);
  if (!found) throw new Error(`No link to ${path} in: ${text}`);
  return found[1];
};
export const idIn = (link: string) => link.split('/').at(-1) ?? '';
