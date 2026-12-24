import { fetchAction } from 'convex/nextjs';
import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';
import { api } from '@/convex/_generated/api';
import { keepSession, samplePath } from '../session';

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ticket = request.nextUrl.searchParams.get('ticket') ?? '';
  const entered = await fetchAction(api.samples.enter, { slug, ticket });
  if (entered) await keepSession(slug, entered.session);
  redirect(samplePath(slug));
}
