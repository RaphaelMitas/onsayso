import type { ReactNode } from 'react';
import { leave } from '@/app/actions';
import { Button } from '../ui/Button';
import { Front } from './Front';

type NoEntryProps = { title: string; problem: string; exit?: string; children?: ReactNode };

export function NoEntry({ title, problem, exit = 'Sign out', children }: NoEntryProps) {
  return (
    <Front title={title}>
      <p>{problem}</p>
      {children}
      <form action={leave}>
        <Button type="submit">{exit}</Button>
      </form>
    </Front>
  );
}
