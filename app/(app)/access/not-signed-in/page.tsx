'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import { InviteMessage } from '@/components/settings/InviteMessage';
import { useViewer } from '@/components/shell/viewer';
import { CopyButton } from '@/components/ui/Copy';
import { LongList } from '@/components/ui/LongList';
import { PersonMark } from '@/components/ui/marks';
import { Missing, Page, PageLoading, Section } from '@/components/ui/Page';
import { Empty, Row, Rows } from '@/components/ui/Rows';
import { api } from '@/convex/_generated/api';
import { agoWords, peopleWords } from '@/convex/lib/describe';

const title = 'Never signed in';

export default function NotSignedInPage() {
  const { me } = useViewer();
  const [now] = useState(Date.now);
  const people = useQuery(api.people.notSignedIn, me.isAdmin ? { now } : 'skip');
  const settings = useQuery(api.settings.get, me.isAdmin ? {} : 'skip');
  if (!me.isAdmin) return <Missing title="Only admins can open this page">Ask an admin who is still missing.</Missing>;
  if (!people || !settings) return <PageLoading title={title} />;
  return (
    <Page
      title={title}
      back={{ href: '/access', label: 'Access' }}
      intro="People you invited more than three days ago who have not been here yet."
    >
      {people.length === 0 ? (
        <Empty>Nobody is missing.</Empty>
      ) : (
        <>
          <Section
            title={peopleWords(people.length)}
            aside={<CopyButton label="Copy all addresses" text={people.map(({ email }) => email).join('; ')} />}
          >
            <LongList
              label="Pages of people"
              size={10}
              search="Find one of them"
              items={people}
              read={({ name, email }) => `${name} ${email}`}
            >
              {(shown) => (
                <Rows label="People who never signed in">
                  {shown.map(({ id, name, email, invitedAt }) => (
                    <Row
                      key={id}
                      mark={<PersonMark name={name} />}
                      title={name}
                      href={`/access?who=${id}`}
                      meta={`${email}, invited ${agoWords(invitedAt)}`}
                    />
                  ))}
                </Rows>
              )}
            </LongList>
          </Section>
          <Section title="Send this again" note="Put the addresses in BCC, so nobody sees who else is missing.">
            <InviteMessage settings={settings} />
          </Section>
        </>
      )}
    </Page>
  );
}
