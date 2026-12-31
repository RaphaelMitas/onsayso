# Onsayso

Let everyone's AI agent do real work in your company's tools, with only the access that person has.

People connect Claude, ChatGPT or Cursor once to one company address. Their agents can then use the tools that person can use. If a tool is locked, the agent asks its owner and waits. The owner opens it for the person and their agents, or allows just that one action once, and the agent carries on. Every action through this address is recorded with the person, the agent and the tool. You run the app yourself, one deployment per company.

This is new software. It runs in a demo and in tests, but no company uses it yet, and nobody is on call for it. What it costs, how much work it is, what happens when a service is down, what has not been tested and how to leave is in [Before you sign](docs/before-you-sign.md), also [auf Deutsch](docs/before-you-sign.de.md).

## Try it

Online, without an account: https://onsayso.vercel.app. Everyone shares that demo, so don't type anything private. It goes back to its start by itself.

Or on your own computer. You need Node 26 and pnpm:

```bash
pnpm install
pnpm demo
```

Open http://localhost:3000 and press "Watch it happen, 1 minute". Everything in the demo is invented and stays on your machine.

`pnpm demo` starts a local Convex backend, the app, an example intranet tool (`examples/dock-console`) and the connector that reaches it.

## How it works

```mermaid
flowchart TD
    Agent[Claude, ChatGPT, Cursor] -->|one address| Gate{May this person do this?}
    Browser[The person in the browser] --> Gate
    Gate -->|locked| Request[Request to the owner]
    Request -->|open, or once| Gate
    Gate -->|look up| Run[Run it]
    Gate -->|change| Check[The person confirms the exact action]
    Check --> Run
    Run --> Cloud[Cloud apps through Composio]
    Run --> Office[Intranet tools through the connector]
    Run --> Record[Record: who, agent, tool, action]
```

- **Who can use a tool:** one person, a group or everyone. Groups come from the company directory or are made in the app. A group made in the app can also contain directory groups. Access only adds up, so the app can always say why someone has it.
- **Two levels:** look up, or look up and change.
- **A yes lasts or counts once.** An open tool stays open until someone closes it. If an agent already tried something exact, the owner can allow only that, one time.
- **Agents never get more than their person.** Per action you choose "go ahead", "ask me first" or "never". Owners can require a check every time, or set a limit such as 50 euros each, 5 a day for each person and 250 euros a day for everyone: small ones go ahead, bigger ones wait for the owner. An action that can be in different currencies gets no limit. Agents can ask for access, but can't approve it or change groups.
- **The question comes to you:** press "Tell me on this device" under Requests or For your OK, and your phone or computer gets a message when someone needs you. A tap opens exactly that decision. There is no yes button in the message. Until you allow more on that device, it says only who needs you, and nothing an AI app wrote, not even its name. Every device that is added, changed or stopped is announced on all your devices, and by email if you set that up. It needs no account: your deployment makes its own keys. On an iPhone, add the app to the home screen first. Not tested on a real iPhone yet. The public demo sends no messages, because its visitors share the same people.
- **Browser and agent together:** a tool that checks access here opens and closes in both places at once. Cloud apps such as Linear decide themselves who can sign in to their website, so approving one opens it for agents only.
- **Nobody opens a tool for just themselves**, with two exceptions: the only admin, and whoever adds a cloud app that uses their own account. An admin may open a tool for everyone, or for a group of at least 3 people they are in. That is marked, and the owner and the other admins are told.
- **Numbers:** they have no names, and stay hidden below 5 people. One exception: an owner who sets a limit sees past amounts and times, and the sum of the last 24 hours, without names but also in a small team. "This week" shows admins what needs them, "The last three months" is one page to print, and "What AI apps can change here" lists every action that changes something and who has to say yes. A pilot opens up to three tools for one group, and ends on one page with its numbers and your decision.
- **Records:** your own record is yours. An admin needs a reason to open it, and you can see that it happened. What agents send is recorded too, unless the owner of the tool switches that off. For a cloud app you choose when you add it. The page "What we store" lists everything, in English and in German.

## Set it up for a company

Convex hosts the database and the agent address. You host the web app anywhere Next.js runs. This setup has only partly been run against real accounts, so expect to adjust it.

1. Create the production deployment. The region can't be changed later, so pick it now, for example `npx convex deployment create production --type prod --default --region aws-eu-west-1` for Ireland.
2. Create a WorkOS environment with AuthKit. Copy `.env.local.example` to `.env.local` and fill it in. On your host, use the same values, but set `NEXT_PUBLIC_WORKOS_REDIRECT_URI` to `https://your-address/callback` and `NEXT_PUBLIC_CONVEX_URL` to the URL of the production deployment. Add the same callback address in WorkOS.
3. Set these with `npx convex env set --prod`:

| Name                                 | Needed for                                                               |
| ------------------------------------ | ------------------------------------------------------------------------ |
| `WORKOS_CLIENT_ID`, `WORKOS_API_KEY` | Sign-in, and the company directory                                       |
| `ADMIN_EMAIL`                        | The first admin                                                          |
| `APP_URL`                            | Links in emails and agent answers                                        |
| `AUTHKIT_DOMAIN`                     | Agents signing in through the browser, for example `example.authkit.app` |
| `COMPOSIO_API_KEY`                   | Cloud apps                                                               |
| `RESEND_API_KEY`, `EMAIL_FROM`       | Emails to owners and the people who asked                                |

4. In WorkOS, turn on Client ID Metadata Documents, and add the address from the page "Connect your AI app" as resource indicator. Agents that register another way are recorded as "Unknown AI app".
5. Run `npx convex deploy`, then `pnpm build` and `pnpm start` on your host.
6. Sign in as the admin. The app walks you through the rest, and asks who has to agree before anyone looks at a named record. For a small pilot, leave the email domains empty, invite people one by one, and choose "Start with one group instead" at the end.

Never set `DEMO_JWKS`, `DEMO_PRIVATE_JWK` or `PUBLIC_DEMO` on a real deployment. They let anyone sign in as anyone, and `PUBLIC_DEMO` deletes everything again and again.

Good to know before real use:

- WorkOS charges per connection for single sign-on and directory sync in production. Groups made in the app work without either.
- Without a company directory, pause people who leave by hand. Until then their agent keys keep working.
- Composio keeps inputs and results of cloud app actions for up to a year by default. Zero Data Retention is a paid add-on, does not remove older logs, and covers Composio's own sign-in apps only on Enterprise.
- Only actions through this address are recorded. Turn off other connectors in your AI apps if you need the full picture.
- A named record of employees' work may need the agreement of your works council. You can print "What we store" for them.

## Tables

Anyone can add a table under "Add a tool": paste cells from Excel or Google Sheets. Until its owner opens it, others only find its name and one line about what it is for, never headings or cells. AI apps look things up in it. Before they change a cell or add a row, the person sees the old and the new value and says yes. The owner can also change it by hand. The owner or an admin can remove it: everyone loses it, the cells are deleted, the record stays. Columns that look personal or secret start left out, but this is only a guess from headings and patterns. The most is 2,000 rows.

## Office tools

Under "Add a tool", "Only in the office", "Connect a computer", an admin gets one command. Paste it into a terminal on a computer that stays on and can reach the tools. It needs Node.js 22 or newer, and nothing from this repository. It makes its own folder, `~/onsayso/<name of the computer>`.

It asks there what to share:

1. **Something with an address.** Paste the address you open in your browser, look at the answer, say which part changes. If the tool wants a password or key, it says where that is kept, then asks for it without showing it. This way AI apps can only look things up.
2. **A program on this computer.** It lists the MCP servers that Claude, Cursor or VS Code already use there. One starts only after a yes that names it, and is shared only after a second yes.

Everything else, such as changes or a body, is for a hand-written `connector.json` (below) or an MCP server. Then press "Add" in the browser. Nobody can use a tool until it is opened for them. Whoever has the tool can try its look-ups right on its page.

The last choice in its menu always ends it. On a Mac it offers to keep running when the window closes. In its folder:

| Command                 | What it does                                              |
| ----------------------- | --------------------------------------------------------- |
| `node onsayso.mjs`      | Starts it in this window, to share more or to turn it off |
| `node onsayso.mjs stop` | Ends it and removes it from the background                |

The background is a launchd agent, without admin rights. On Linux and Windows the window has to stay open. After sleep or a lost network it connects again by itself.

That computer calls the app, never the other way round. What it may call is saved on that computer in `connector.json`, together with the keys, in a file only that user can read, and only that computer can change it. The app gets the names of the actions, one example for a look-up, and the answers. New and changed actions are off until someone picks them. A new command for a computer turns all its tools off until their owner, or an admin who did not make the command, turns them on again. Whoever became owner or admin less than a day ago cannot do that. The owners and admins are told, also those who stopped being one that day. An owner or admin can remove an office tool: everyone loses it, the record stays.

You can also write the file by hand, see `examples/dock-console/connector.json`:

```bash
CONNECTOR_KEY=... CONVEX_URL=... node connector/index.ts --config connector.json
```

A tool's own website can ask who may come in. Send the key from the tool's settings page as `Authorization: Bearer ...` to your Convex site address, the one that ends in `.convex.site`:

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
