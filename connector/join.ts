import { ConvexError } from 'convex/values';
import type { Config } from './config.ts';
import type { openFile } from './file.ts';

type File = ReturnType<typeof openFile>;

export async function finishEarlier(files: { file: File; waiting: File }, beat: (key: string) => Promise<unknown>) {
  const { file, waiting } = files;
  if (!waiting.exists()) return;
  const known = waiting.read();
  try {
    await beat(known.key ?? '');
    file.write(known);
  } catch (error) {
    if (!(error instanceof ConvexError)) throw error;
  }
  waiting.remove();
}

export async function joinAs(next: Config, files: { file: File; waiting: File }, tell: () => Promise<unknown>) {
  const { file, waiting } = files;
  waiting.write(next);
  try {
    await tell();
  } catch (error) {
    if (error instanceof ConvexError) waiting.remove();
    throw error;
  }
  file.write(next);
  waiting.remove();
}
