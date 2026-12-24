# Hackathon log

- **Project:** Knowledge Library
- **Event:** Build Break
- **What it does:** Starter app where signed-in users add numbers to a list that updates live.
- **Live app:** not deployed
- **Repo:** none
- **Frontend:** not deployed
- **Convex deployment:** not deployed
- **Components:** none
- **Partner stack:** convex, workos
- **Convex features:** schema, queries, mutations, actions, realtime queries, server-preloaded queries
- **Auth:** WorkOS
- **AI models:** none
- **Started:** 2026-12-22T10:47:06Z
- **Last updated:** 2026-12-22T10:50:42Z

## Partner evidence

- **Convex:** schema, query, mutation, and action backing the numbers list (`convex/schema.ts`, `convex/myFunctions.ts`, `app/page.tsx`)
- **WorkOS:** AuthKit sign-in and session tokens passed to Convex as custom JWTs (`convex/auth.config.ts`, `proxy.ts`, `components/ConvexClientProvider.tsx`, `app/callback/route.ts`)

## Log

### 2026-12-22

Started from the Convex Next.js + WorkOS AuthKit template. Sign-in, sign-up, and
callback routes go through AuthKit, and Convex trusts WorkOS tokens. Signed-in
users add numbers through a mutation and see them live through `useQuery`, and a
server page preloads the same query (`convex/myFunctions.ts`, `app/page.tsx`,
`app/server/page.tsx`). No Git history yet, so dates come from file modification
times.
