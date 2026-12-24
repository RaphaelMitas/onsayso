import { fetchAction, fetchQuery } from 'convex/nextjs';
import { api } from '@/convex/_generated/api';
import { isDemo } from '@/lib/demo';
import { productName } from '@/lib/product';
import { sessionToken } from '@/lib/session';
import { enterDemo } from './demo/actions';

export default async function Page() {
  const token = await sessionToken();
  if (token) {
    const { problem } = await fetchAction(api.session.signIn, {}, { token });
    return <main>{problem ?? 'Signed in'}</main>;
  }
  if (!isDemo) return <a href="/sign-in">Sign in to {productName}</a>;
  const personas = await fetchQuery(api.demo.personas);
  return (
    <form action={enterDemo}>
      {personas.map((persona) => (
        <button key={persona.key} name="person" value={persona.key}>
          {persona.name}
        </button>
      ))}
    </form>
  );
}
