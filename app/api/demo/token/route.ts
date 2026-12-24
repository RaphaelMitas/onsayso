import { demoToken } from '@/lib/demo';

export async function GET() {
  return Response.json({ token: await demoToken() }, { headers: { 'Cache-Control': 'no-store' } });
}
