# Knowledge Library

Give every employee's AI the access that person has, never more, with a name on every action.

People connect Claude, ChatGPT or Cursor once to one company address. Their agents can then use the tools that person can use. A locked tool turns into a request, the person who owns the tool decides, and one yes opens it in the browser and for the agent. You run the app yourself, one deployment per company.

## Try it

You need Node 26 and pnpm. No accounts.

```bash
pnpm install
pnpm demo
```

Open http://localhost:3000, pick Mira Adler and choose "Watch an agent". Everything in the demo is invented and stays on your machine.

`pnpm demo` starts a local Convex backend, the app, an example intranet tool (`examples/dock-console`) and the connector that reaches it.

## How it works

```mermaid
flowchart TD
    Agent[Claude, ChatGPT, Cursor] -->|one address| Gate{May this person do this?}
    Browser[The person in the browser] --> Gate
    Gate -->|locked| Request[Request to the owner]
    Request -->|open| Gate
    Gate -->|look up| Run[Run it]
    Gate -->|change| Check[The person confirms the exact action]
    Check --> Run
    Run --> Cloud[Cloud apps through Composio]
    Run --> Office[Intranet tools through the connector]
    Run --> Record[Record: who, agent, tool, action]
```

- **Who can use a tool:** one person, a group or everyone. Groups come from the company directory or are made in the app. A group made in the app can also contain directory groups. Access only adds up, so the app can always say why someone has it.
- **Two levels:** look up, or look up and change.
- **Agents never get more than their person.** Per action you choose "go ahead", "ask me first" or "never". Owners can require a check every time. Agents can ask for access, but can't approve it or change groups.
- **Nobody opens a tool for themselves**, unless there is only one admin. That is marked in the data.
- **Records:** usage numbers have no names. Your own record is yours. An admin needs a reason to open it, and you can see that it happened. The page "What we store" lists everything.

## Set it up for a company

1. Create a Convex project with `npx convex dev`, and a WorkOS environment with AuthKit. Copy `.env.local.example` to `.env.local` and fill it in.
2. Set these on the Convex deployment with `npx convex env set`:

| Name                                 | Needed for                                                               |
| ------------------------------------ | ------------------------------------------------------------------------ |
| `WORKOS_CLIENT_ID`, `WORKOS_API_KEY` | Sign-in, and the company directory                                       |
| `ADMIN_EMAIL`                        | The first admin                                                          |
| `APP_URL`                            | Links in emails and agent answers                                        |
| `AUTHKIT_DOMAIN`                     | Agents signing in through the browser, for example `example.authkit.app` |
| `COMPOSIO_API_KEY`                   | Cloud apps                                                               |
| `RESEND_API_KEY`, `EMAIL_FROM`       | Emails to owners and the people who asked                                |

3. In WorkOS, turn on the MCP client registration you want under Connect, and add the address from the page "Connect an agent" as resource indicator.
4. Sign in as the admin. The app walks you through the rest.

Never set `DEMO_JWKS` or `DEMO_PRIVATE_JWK` on a real deployment. They let anyone sign in as anyone.

Good to know before real use:

- WorkOS charges per connection for single sign-on and directory sync in production. Groups made in the app work without either.
- Composio keeps inputs and results of cloud app actions for up to a year by default. You can turn that off on paid plans.
- Only actions through this address are recorded. Turn off other connectors in your AI apps if you need the full picture.
- A named record of employees' work may need the agreement of your works council.

## Office tools

An admin creates a connector under "Add a tool" and runs one command on a machine inside the network:

```bash
CONNECTOR_KEY=... CONVEX_URL=... node connector/index.ts --config connector.json
```

It only connects outward. The config file lists exactly which addresses it may call, and the app can only ask for those by name. See `examples/dock-console/connector.json`.

A tool's own website can ask who may come in, with a key from its settings page:

| Request                                          | Answer                           |
| ------------------------------------------------ | -------------------------------- |
| `POST /access/redeem` with `{ "ticket": "..." }` | The person and their level, once |
| `POST /access/check` with `{ "email": "..." }`   | `look`, `change` or `null`       |

Check on every request. Treat an error as "no".

## Work on it

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm test:e2e
```

Built with Convex, WorkOS AuthKit, Composio and Next.js. MIT licensed.
