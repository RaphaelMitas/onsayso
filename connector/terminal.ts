import { clearLine, createInterface, cursorTo } from 'node:readline';
import { styleText } from 'node:util';
import { ConvexError } from 'convex/values';

export const bold = (text: string) => styleText('bold', text);
export const dim = (text: string) => styleText('dim', text);

export const plain = (text: string) => text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').trim();

export function messageOf(error: unknown) {
  if (error instanceof ConvexError && typeof error.data === 'string') return error.data;
  return error instanceof Error ? error.message : String(error);
}

export function openTerminal() {
  const reader = createInterface({ input: process.stdin, output: process.stdout });
  const lines = reader[Symbol.asyncIterator]();
  let isAsking = false;
  reader.on('SIGINT', () => process.kill(process.pid, 'SIGINT'));

  async function read(prompt: string) {
    reader.setPrompt(prompt);
    reader.prompt();
    isAsking = true;
    const { value, done } = await lines.next();
    isAsking = false;
    return done ? null : value;
  }

  return {
    read,
    say: (text = '') => {
      if (isAsking) {
        clearLine(process.stdout, 0);
        cursorTo(process.stdout, 0);
      }
      console.log(text && text.replace(/^/gm, '  '));
      if (isAsking) reader.prompt(true);
    },
    ask: async (question: string, usual: string) => {
      const answer = (await read(`  ${question} ${usual ? dim(`[${usual}] `) : ''}`)) ?? '';
      return answer.trim() || usual;
    },
    isYes: async (question: string, usual: boolean) => {
      const answer = ((await read(`  ${question} ${dim(usual ? '(Y/n) ' : '(y/N) ')}`)) ?? '').trim();
      return answer ? /^[yj]/i.test(answer) : usual;
    },
  };
}

export type Terminal = ReturnType<typeof openTerminal>;
