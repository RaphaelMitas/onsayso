import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ActionForm } from './ActionForm';
import { samplePage, samplePath } from './session';

export const metadata: Metadata = { title: 'Sample tool', referrer: 'no-referrer' };

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ ticket?: string | string[] }> };

export default async function SamplePage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { ticket } = await searchParams;
  if (typeof ticket === 'string') redirect(`${samplePath(slug)}/enter?ticket=${encodeURIComponent(ticket)}`);

  const page = await samplePage(slug);
  if (!page) {
    return (
      <main className="mx-auto max-w-2xl px-5 py-16">
        <h1 className="text-2xl font-semibold">This tool is not open for you</h1>
        <p className="mt-2 text-neutral-500">Open it again from your list of tools, or ask for access there.</p>
      </main>
    );
  }
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-8 px-5 py-12">
      <header>
        <p className="text-sm text-neutral-500">Sample tool, signed in as {page.person}</p>
        <h1 className="mt-1 text-2xl font-semibold">{page.tool.name}</h1>
        <p className="mt-1 text-neutral-500">{page.tool.description}</p>
      </header>
      {page.actions.map((action) => (
        <ActionForm key={action.id} slug={slug} action={action} />
      ))}
      <ul className="divide-y divide-neutral-500/20 border-y border-neutral-500/20">
        {page.records.map((record) => (
          <li key={record.id} className="py-3">
            <p className="font-medium">{record.title}</p>
            <p className="text-sm text-neutral-500">{record.detail}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
