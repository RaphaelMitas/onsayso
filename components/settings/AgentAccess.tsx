'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { momentWords } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { AgentMark } from '../ui/marks';
import { notify } from '../ui/Notice';
import { RowsLoading, Section } from '../ui/Page';
import { Empty, Row, Rows, Tag } from '../ui/Rows';

type App = FunctionReturnType<typeof api.agentKeys.connected>[number];

export function AgentAccess({ personId }: { personId: Id<'people'> }) {
  const { me, company } = useViewer();
  const apps = useQuery(api.agentKeys.connected, { personId });
  const now = useNow();
  const [open, setOpen] = useState<App | 'all' | null>(null);
  const isSelf = me.id === personId;
  return (
    <Section
      title={isSelf ? 'Your connected AI apps' : 'Connected AI apps'}
      note={
        isSelf
          ? 'They can use your tools for you. Disconnect one if you don’t know it or lost the device.'
          : 'Only the names and when each was last used. Not what they did.'
      }
      aside={apps && apps.length > 1 && <Button onClick={() => setOpen('all')}>Disconnect all</Button>}
    >
      {!apps && <RowsLoading count={2} />}
      {apps?.length === 0 && <Empty>No AI app is connected.</Empty>}
      {apps && apps.length > 0 && (
        <Rows>
          {apps.map((app) => (
            <Row
              key={app.key}
              mark={<AgentMark />}
              title={app.name}
              tag={company.isDemo && app.app.type !== 'key' && <Tag>Example</Tag>}
              meta={[
                app.app.type === 'key' ? 'Uses a personal key' : 'Signed in through the browser',
                app.lastUsedAt ? `last used ${momentWords(app.lastUsedAt, now)}` : 'never used',
              ].join(', ')}
              aside={
                <Button onClick={() => setOpen(app)} aria-label={`Disconnect ${app.name}`}>
                  Disconnect
                </Button>
              }
            />
          ))}
        </Rows>
      )}
      {open && <DisconnectDialog personId={personId} isSelf={isSelf} app={open} onClose={() => setOpen(null)} />}
    </Section>
  );
}

type DisconnectProps = { personId: Id<'people'>; isSelf: boolean; app: App | 'all'; onClose: () => void };

function DisconnectDialog({ personId, isSelf, app, onClose }: DisconnectProps) {
  const disconnect = useMutation(api.agentKeys.disconnect);
  const { run, ...state } = useRun();
  const isAll = app === 'all';
  const name = isAll ? 'All AI apps' : app.name;
  const verb = isAll ? 'are' : 'is';
  return (
    <ConfirmDialog
      title={isAll ? 'Disconnect all AI apps?' : `Disconnect ${name}?`}
      confirm={isAll ? 'Disconnect all' : 'Disconnect'}
      danger
      onConfirm={() =>
        run(async () => {
          await disconnect({ personId, app: isAll ? { type: 'all' } : app.app });
          notify(`${name} ${verb} disconnected`);
        })
      }
      onClose={onClose}
      {...state}
    >
      <p>
        {name} can’t use any tool from now on, and what {isAll ? 'they have' : 'it has'} waiting for an OK ends.{' '}
        {isSelf ? 'Your own access' : 'The person’s own access'} stays the same. To use {isAll ? 'an AI app' : name}{' '}
        again, connect it anew.
      </p>
    </ConfirmDialog>
  );
}
