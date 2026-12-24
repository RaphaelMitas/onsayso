import { ConvexError } from 'convex/values';

export function refuse(message: string): never {
  throw new ConvexError(message);
}
