import { firstName } from '@/lib/words';
import { Status } from '../ui/Status';

export function ForAsker({ person }: { person: string }) {
  const name = firstName(person);
  return (
    <p>
      <Status tone="no">This is for {name} personally.</Status> The name or email of {name} is in it.
    </p>
  );
}
