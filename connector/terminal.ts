import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { styleText } from 'node:util';
import { ConvexError } from 'convex/values';

export const bold = (text: string) => styleText('bold', text);
export const dim = (text: string) => styleText('dim', text);

export const plain = (text: string) => text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').trim();

const OURS = new Set(['\n', '\u001b[1m', '\u001b[2m', '\u001b[22m']);

export const clean = (text: string) =>
  text
    .split(/(\p{Cc}\[\d+m|\n)/u)
    .map((piece) => (OURS.has(piece) ? piece : piece.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ')))
    .join('');

export function messageOf(error: unknown) {
  if (error instanceof ConvexError && typeof error.data === 'string') return error.data;
  return error instanceof Error ? error.message : String(error);
}

export function openTerminal() {
  let prompt = '';
  let answer: ((line: string | null) => void) | null = null;
  let isHidden = false;
  let isClosed = false;
  const output = new Writable({
    write: (chunk, _, done) => {
      if (!isHidden) process.stdout.write(chunk);
      done();
    },
  });
  Object.defineProperty(output, 'columns', { get: () => process.stdout.columns });
  const reader = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  const take = (line: string | null) => {
    answer?.(line);
    answer = null;
  };
  reader.on('line', take);
  reader.on('SIGINT', () => process.kill(process.pid, 'SIGINT'));
  reader.on('close', () => {
    isClosed = true;
    take(null);
  });

  async function read(question: string) {
    if (isClosed) return null;
    prompt = clean(question);
    reader.setPrompt(prompt);
    reader.prompt();
    return await new Promise<string | null>((resolve) => {
      answer = resolve;
    });
  }

  function say(text = '') {
    if (answer) process.stdout.write('\r\u001b[J');
    console.log(clean(text && text.replace(/^/gm, '  ')));
    if (answer && isHidden) process.stdout.write(prompt);
    else if (answer) reader.prompt(true);
  }

  async function ask(question: string, usual = ''): Promise<string> {
    const line = await read(`  ${question} ${usual ? dim(`[${plain(usual)}] `) : ''}`);
    if (line === null) throw new Error('Nothing was shared.');
    return plain(line) || plain(usual) || (await ask(question));
  }

  return {
    say,
    ask,
    isClosed: () => isClosed,
    askHidden: async (question: string) => {
      process.stdout.write(`  ${question} `);
      isHidden = true;
      const line = await read(`  ${question} `).finally(() => {
        isHidden = false;
        process.stdout.write('\n');
      });
      if (line === null) throw new Error('Nothing was shared.');
      return line.trim();
    },
    isYes: async (question: string, usual: boolean) => {
      const line = await read(`  ${question} ${dim(usual ? '(Y/n) ' : '(y/N) ')}`);
      return line?.trim() ? /^\s*[yj]/i.test(line) : line !== null && usual;
    },
    choose: async (question: string, options: string[], { usual = '', isMany = false } = {}) => {
      say();
      say(bold(question));
      options.forEach((option, index) => say(`${String(index + 1).padStart(3)}  ${option}`));
      for (;;) {
        const words = (await ask(isMany ? 'Number, or several like 1 2:' : 'Number:', usual)).split(/[\s,]+/);
        const picked = [...new Set(words.map((word) => Number(word) - 1))];
        if (picked.every((index) => options[index] !== undefined) && (isMany || picked.length === 1)) return picked;
        say(`Type a number from 1 to ${options.length}.`);
      }
    },
  };
}

export type Terminal = ReturnType<typeof openTerminal>;
