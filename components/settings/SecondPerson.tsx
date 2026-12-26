import type { ReactNode } from 'react';
import { useState } from 'react';
import { InvitePeople } from '../access/InvitePeople';
import { Button } from '../ui/Button';
import { Choices } from '../ui/Choices';
import type { Settings } from './CompanyForm';
import { NameGuardian } from './Guardian';

type SecondPersonProps = { guardian: Settings['guardian']; back: ReactNode; onDone: () => void };

export function SecondPerson({ guardian, back, onDone }: SecondPersonProps) {
  const [answer, setAnswer] = useState<'someone' | 'nobody' | null>(null);
  const [picking, setPicking] = useState(false);
  const isNamed = guardian?.isActive === true;
  return (
    <>
      <div className="grid max-w-lg gap-4">
        {isNamed ? (
          <p className="text-base font-medium">
            {guardian.name} has to agree. Only with a yes from them can this change.
          </p>
        ) : (
          <Choices<'someone' | 'nobody'>
            legend="Your answer"
            value={answer}
            onChange={setAnswer}
            options={[
              {
                value: 'someone',
                label: 'Someone, for example from the works council',
                detail: 'Nobody can look alone. This can only be ended with a yes from this person.',
              },
              {
                value: 'nobody',
                label: 'Nobody',
                detail: 'One admin can look alone, with a reason. You can name someone later in the settings.',
              },
            ]}
          />
        )}
        {answer === 'someone' && !isNamed && (
          <div className="grid justify-items-start gap-2">
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setPicking(true)}>Choose the person</Button>
              <InvitePeople />
            </div>
            <p className="text-soft">If this person is not here yet, invite them first.</p>
          </div>
        )}
      </div>
      <div className="flex gap-2">
        <Button look="primary" disabled={!isNamed && answer !== 'nobody'} onClick={onDone}>
          Continue
        </Button>
        {back}
      </div>
      {picking && <NameGuardian onClose={() => setPicking(false)} />}
    </>
  );
}
