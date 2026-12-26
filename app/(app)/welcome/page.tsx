'use client';

import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { CompanyForm } from '@/components/settings/CompanyForm';
import { EveryoneTools } from '@/components/settings/EveryoneTools';
import { InviteMessage } from '@/components/settings/InviteMessage';
import { Services } from '@/components/settings/Services';
import { useViewer } from '@/components/shell/viewer';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Problem } from '@/components/ui/Message';
import { Missing, Page, PageLoading } from '@/components/ui/Page';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';

const steps = [
  { title: 'Set up your company', intro: 'Two questions, then your colleagues can come in.' },
  {
    title: 'What does everyone get?',
    intro: 'Tools you open here work for the whole company from the first day. Everything else starts with a request.',
  },
  { title: 'Outside services', intro: 'None of these are needed to start. You find them again in the settings.' },
  { title: 'Tell everyone', intro: 'All set. Send this message, or try it yourself first.' },
];
const last = steps.length - 1;

export default function WelcomePage() {
  const { me } = useViewer();
  const settings = useQuery(api.settings.get, me.isAdmin ? {} : 'skip');
  const update = useMutation(api.settings.update);
  const { run, pending, problem } = useRun();
  const [step, setStep] = useState(0);
  if (!me.isAdmin)
    return <Missing title="An admin sets this up">You can use your tools as soon as they are done.</Missing>;
  if (!settings) return <PageLoading title={steps[0].title} />;

  const back = <Button onClick={() => setStep(step - 1)}>Back</Button>;
  const finish = () =>
    run(async () => {
      await update({ setupDone: true });
      setStep(last);
    });

  return (
    <Page
      key={step}
      title={steps[step].title}
      focusTitle={step > 0}
      intro={
        <>
          <p className="mb-1 font-medium text-ink">
            Step {step + 1} of {steps.length}
          </p>
          {steps[step].intro}
        </>
      }
    >
      {step === 0 && <CompanyForm settings={settings} submitLabel="Continue" onSaved={() => setStep(1)} />}
      {step === 1 && (
        <>
          <EveryoneTools />
          <div className="flex gap-2">
            <Button look="primary" onClick={() => setStep(2)}>
              Continue
            </Button>
            {back}
          </div>
        </>
      )}
      {step === 2 && (
        <>
          <Services settings={settings} />
          <Problem>{problem}</Problem>
          <div className="flex gap-2">
            <Button look="primary" pending={pending} onClick={() => void finish()}>
              Finish
            </Button>
            {back}
          </div>
        </>
      )}
      {step === last && (
        <>
          <InviteMessage settings={settings} />
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/connect" look="primary">
              Try it yourself
            </ButtonLink>
            <ButtonLink href="/overview/pilot">Start with one group instead</ButtonLink>
            <ButtonLink href="/">Go to tools</ButtonLink>
          </div>
        </>
      )}
    </Page>
  );
}
