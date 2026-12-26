# Hackathon log

- **Project:** Onsayso
- **Event:** Build Break
- **What it does:** Lets people's AI apps use company tools with only the access their person has. A locked tool becomes a request to its owner, who can open it or allow one exact action once. The person confirms changes, and every action is recorded with the person, the AI app and the tool.
- **Live app:** https://onsayso.vercel.app (the demo with an invented company)
- **Repo:** https://github.com/RaphaelMitas/onsayso
- **Frontend:** Vercel
- **Convex deployment:** insightful-marten-280 (production, only the demo)
- **Components:** @convex-dev/rate-limiter
- **Partner stack:** convex, workos, composio
- **Convex features:** schema, indexes, text search, queries, mutations, actions, HTTP actions, scheduled functions, crons, paginated queries, realtime queries, custom JWT auth, typed environment variables
- **Auth:** WorkOS
- **AI models:** none
- **Started:** 2026-12-22T10:47:06Z
- **Last updated:** 2026-12-26T15:59:06Z

## Partner evidence

- **Convex:** database, access rules, the agent address, the queue for intranet tools and all live screens (`convex/schema.ts`, `convex/lib/access.ts`, `convex/mcp.ts`, `convex/jobs.ts`, `convex/crons.ts`)
- **WorkOS:** AuthKit sign-in for people and token checks for agents, and people and groups from Directory Sync. Browser sign-in was run once against a real test environment. Directory Sync and sign-in for AI apps are only tested with stand-ins (`convex/auth.config.ts`, `convex/mcpAuth.ts`, `convex/directory.ts`, `proxy.ts`)
- **Composio:** finds cloud apps, connects accounts and runs their actions after the app has decided. Finding apps and their actions was run with a real key. Connecting an account and running an action are only tested with stand-ins (`convex/lib/composioApi.ts`, `convex/composio.ts`, `convex/cloud.ts`)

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

### 2026-12-26 - 0783f7e

Choosing what AI apps may do in a cloud app starts with a short everyday list,
has pages and search, marks risky actions and can grow later
(`components/tools/ActionPicker.tsx`, `convex/lib/actionAdvice.ts`).

### 2026-12-26 - 7f66034

All controls now come from UI SDK, with our own look: keyboard, focus, sheets on
a phone, page numbers (`components/ui/`).

### 2026-12-26 - fc0136d

Eight reviewers with fixed roles, played by AI, used the app in four rounds:
designers, a managing director, a head of security, a new employee, a tool
owner, an admin, and someone who works through Claude. What they asked for was
built: "Only this once", facts for the owner's decision, stand-ins, a stop for
all AI apps, every change with old and new value, a search in one tool with a
reason, a pilot that ends in a decision, and a printable page without names.
Claude Code was used as a real client in these rounds (`convex/requests.ts`,
`convex/lib/passes.ts`, `convex/changes.ts`, `convex/searches.ts`,
`convex/pilots.ts`, `convex/report.ts`, `convex/mcp.ts`).

### 2026-12-26

New name: Onsayso, from "on your say-so". The demo is online for everyone. It
goes back to its start when nobody uses it, slows down when too much happens,
and is paused by hard usage limits before it could cost anything
(`convex/lib/publicDemo.ts`, `convex/demo.ts`, `convex/crons.ts`).
