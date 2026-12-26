import { fetchAction, fetchQuery } from 'convex/nextjs';
import { notFound } from 'next/navigation';
import { ReactNode } from 'react';
import { NoEntry } from '@/components/shell/NoEntry';
import { Shell } from '@/components/shell/Shell';
import { SignedOut } from '@/components/shell/SignedOut';
import { ViewerProvider } from '@/components/shell/viewer';
import { api } from '@/convex/_generated/api';
import { isDemo } from '@/lib/demo';
import { isMissingFile, sessionToken } from '@/lib/session';

async function admit(token: string) {
  const me = await fetchQuery(api.people.me, {}, { token });
  if (me || isDemo) return { me, problem: null };
  const { problem } = await fetchAction(api.session.signIn, {}, { token });
  return { me: problem ? null : await fetchQuery(api.people.me, {}, { token }), problem };
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  if (await isMissingFile()) notFound();
  const token = await sessionToken();
  const company = await fetchQuery(api.settings.company);
  const { me, problem } = token ? await admit(token) : { me: null, problem: null };
  if (problem) return <NoEntry title="You can’t get in yet" problem={problem} />;
  if (!token) return <SignedOut companyName={company.name} isPublicDemo={company.isPublicDemo} />;
  return (
    <ViewerProvider me={me} company={company}>
      <Shell>{children}</Shell>
    </ViewerProvider>
  );
}
