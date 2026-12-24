import type { z } from 'zod';

export type Reply<T> = { ok: true; data: T } | { ok: false; status: number; body: unknown };

export async function callOutside<T>(url: URL, init: RequestInit, shape: z.ZodType<T>): Promise<Reply<T>> {
  try {
    const response = await fetch(url, init);
    const body: unknown = await response.json().catch(() => null);
    const parsed = response.ok ? shape.safeParse(body) : null;
    return parsed?.success ? { ok: true, data: parsed.data } : { ok: false, status: response.status, body };
  } catch {
    return { ok: false, status: 0, body: null };
  }
}
