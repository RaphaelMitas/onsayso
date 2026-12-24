import { leave } from '@/app/actions';
import { Button } from '../ui/Button';
import { Front } from './Front';

export function NoEntry({ problem }: { problem: string }) {
  return (
    <Front title="You can’t get in yet">
      <p>{problem}</p>
      <form action={leave}>
        <Button type="submit">Sign out</Button>
      </form>
    </Front>
  );
}
