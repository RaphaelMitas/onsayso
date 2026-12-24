import type { ComponentProps } from 'react';
import { enterDemo } from '@/app/actions';
import { Button } from '../ui/Button';

type EnterAsProps = Pick<ComponentProps<typeof Button>, 'look' | 'className' | 'children'> & {
  person: string;
  next: string;
};

export function EnterAs({ person, next, look = 'primary', ...button }: EnterAsProps) {
  return (
    <form action={enterDemo}>
      <input type="hidden" name="next" value={next} />
      <Button type="submit" look={look} name="person" value={person} {...button} />
    </form>
  );
}
