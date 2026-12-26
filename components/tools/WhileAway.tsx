'use client';

import { useMutation, useQuery } from 'convex/react';
import Link from 'next/link';
import { api } from '@/convex/_generated/api';
import { focusTitle } from '@/lib/focusOnMount';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { Problem } from '../ui/Message';
import { Section } from '../ui/Page';

export function WhileAway() {
  const report = useQuery(api.standIns.report);
  const read = useMutation(api.standIns.reportRead);
  const { run, pending, problem } = useRun();
  if (!report) return null;
  const close = () =>
    run(async () => {
      await read({});
      focusTitle();
    });
  return (
    <Section title="While you were away">
      <div className="grid justify-items-start gap-3 rounded-xl border border-edge bg-raised p-4 shadow-[0_1px_3px_rgb(0_0_0/0.06)]">
        <p className="text-base font-semibold">{report.did}</p>
        <ul className="grid list-disc gap-1 pl-4.5 marker:text-soft">
          {report.rows.map(({ id, words }) => (
            <li key={id}>
              <Link href={`/requests/${id}`} className="underline decoration-edge underline-offset-3">
                {words}
              </Link>
            </li>
          ))}
        </ul>
        <Problem>{problem}</Problem>
        <Button pending={pending} onClick={() => void close()}>
          I have read it
        </Button>
      </div>
    </Section>
  );
}
