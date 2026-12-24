'use client';

import { useConvexAuth, useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { Button } from '../ui/Button';
import { NoEntry } from './NoEntry';
import { Personas } from './Personas';
import { RestartDialog } from './RestartDialog';

export function LockedOut({ isDemo }: { isDemo: boolean }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  if (!isLoading && !isAuthenticated) {
    return <NoEntry title="You were signed out" problem="Sign in again to go on." exit="Go to sign-in" />;
  }
  return (
    <NoEntry
      title="You are paused"
      problem="Ask an admin to let you back in."
      exit={isDemo ? 'Leave the demo' : undefined}
    >
      {isDemo && <DemoWaysOut />}
    </NoEntry>
  );
}

function DemoWaysOut() {
  const personas = useQuery(api.demo.personas);
  const [restarting, setRestarting] = useState(false);
  return (
    <div className="grid gap-3">
      <p>This is the demo, so you can also be someone else or start over.</p>
      {personas && <Personas personas={personas} />}
      <Button className="justify-self-start" onClick={() => setRestarting(true)}>
        Start the demo over
      </Button>
      {restarting && <RestartDialog onClose={() => setRestarting(false)} />}
    </div>
  );
}
