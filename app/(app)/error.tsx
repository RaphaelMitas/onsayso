'use client';

import { Button } from '@/components/ui/Button';
import { Page } from '@/components/ui/Page';
import { problemOf } from '@/lib/useRun';

export default function AppError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <Page title="This page did not load" intro={problemOf(error)}>
      <Button className="justify-self-start" onClick={reset}>
        Try again
      </Button>
    </Page>
  );
}
