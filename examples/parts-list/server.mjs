import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';

if (!process.env.PARTS_TOKEN) {
  console.error('PARTS_TOKEN is missing');
  process.exit(1);
}

const stock = new Map([
  ['brake lever', 14],
  ['dock lock', 0],
  ['bell', 40],
]);
const answer = (text) => ({ content: [{ type: 'text', text }] });
const part = z.string().describe('Name of the part');

const server = new McpServer({ name: 'parts-list', title: 'Parts list', version: '1.2.0' });

server.registerTool(
  'findPart',
  {
    title: 'Find a part',
    description: 'See how many of a part are in stock.',
    inputSchema: z.object({ part }),
    annotations: { readOnlyHint: true },
  },
  async ({ part: name }) =>
    answer(stock.has(name) ? `${name}: ${stock.get(name)} in stock` : `Parts: ${[...stock.keys()].join(', ')}`),
);

server.registerTool(
  'order.part',
  {
    title: 'Order a part',
    description: 'Order more of a part.',
    inputSchema: z.object({ part, count: z.number().int().min(1).max(100) }),
  },
  async ({ part: name, count }) => {
    stock.set(name, (stock.get(name) ?? 0) + count);
    return answer(`Ordered ${count} of ${name}. There are ${stock.get(name)} now.`);
  },
);

await server.connect(new StdioServerTransport());
