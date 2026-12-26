import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';

export type StoreFacts = FunctionReturnType<typeof api.settings.whatWeStore>;

export type StoreText = {
  title: string;
  intro: string;
  recorded: { title: string; points: string[] };
  notRecorded: { title: string; points: string[] };
  whoSees: { title: string; points: string[] };
  howLong: { title: string; points: string[] };
  services: { title: string; receives: { name: string; what: string }[]; note: string };
};
