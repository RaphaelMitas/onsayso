# Hackathon log

- **Project:** Knowledge Library
- **Event:** Build Break
- **What it does:** Lets people's AI agents use company tools with only the access their person has. Locked tools become requests to the tool's owner, changes are confirmed by the person, and every action is recorded with the person, the agent and the tool.
- **Live app:** not deployed
- **Repo:** private
- **Frontend:** not deployed
- **Convex deployment:** not deployed
- **Components:** @convex-dev/rate-limiter
- **Partner stack:** convex, workos, composio
- **Convex features:** schema, indexes, text search, queries, mutations, actions, HTTP actions, scheduled functions, crons, paginated queries, realtime queries, custom JWT auth, typed environment variables
- **Auth:** WorkOS
- **AI models:** none
- **Started:** 2026-12-22T10:47:06Z
- **Last updated:** 2026-12-24T17:30:12Z

## Partner evidence

- **Convex:** database, access rules, the agent address, the queue for intranet tools and all live screens (`convex/schema.ts`, `convex/lib/access.ts`, `convex/mcp.ts`, `convex/jobs.ts`, `convex/crons.ts`)
- **WorkOS:** AuthKit sign-in for people and token checks for agents, and people and groups from Directory Sync. Written against the docs and tested with stand-ins, not yet run with a real account (`convex/auth.config.ts`, `convex/mcpAuth.ts`, `convex/directory.ts`, `proxy.ts`)
- **Composio:** finds cloud apps, connects accounts and runs their actions after the app has decided. Written against the docs and tested with stand-ins, not yet run with a real account (`convex/lib/composioApi.ts`, `convex/composio.ts`, `convex/cloud.ts`)

## Log

### 2026-12-22

Started from the Convex Next.js + WorkOS AuthKit template. Sign-in, sign-up, and
callback routes go through AuthKit, and Convex trusts WorkOS tokens.

### 2026-12-24 - c168038

Replaced the starter app with the access rules. A tool can be opened for one
person, a group or everyone, a locked tool becomes a request, and the owner
decides. Nobody can raise their own access. An invented company makes the app
usable without accounts (`convex/lib/access.ts`, `convex/requests.ts`,
`convex/groups.ts`, `convex/demo.ts`).

### 2026-12-24 - b21f576

Agents connect to one MCP address served by a Convex HTTP action. They can find
tools, ask for access, wait for the decision and carry on. Changes wait until
the person confirms the exact details. Intranet tools are reached through a
small connector that only connects outward (`convex/mcp.ts`, `convex/calls.ts`,
`convex/checks.ts`, `convex/jobs.ts`, `connector/index.ts`).

### 2026-12-24 - d576c9c

Added cloud apps through Composio, people and groups from WorkOS Directory Sync,
and emails to owners with reminders (`convex/composio.ts`,
`convex/directory.ts`, `convex/notify.ts`, `convex/crons.ts`).

### 2026-12-24 - d41a0df

Built the whole interface for employees, tool owners and admins, and browser
tests that play the main story with a real MCP client (`app/`, `components/`,
`tests/e2e/story.test.ts`).

### 2026-12-24 - bc05c77

In the demo, anyone can watch a scripted agent go through the real rules:
locked, asked, opened, confirmed, recorded. Two rounds of review led to about 60
fixes, for example that a directory problem can no longer wipe group access
(`convex/demoAgent.ts`, `app/(app)/watch/page.tsx`, `convex/directory.ts`).
