# Before you sign

[Auf Deutsch](before-you-sign.de.md)

What a managing director, an IT lead and a works council should know before a company uses this. Prices were looked up on 26 December 2026 on the pages of the vendors. Everything marked "estimate" is our own calculation. No company has run this for months yet, so treat the hours and the usage as a starting point, not as experience.

## The short version

- The software is free and open source under the MIT licence. You pay the services it runs on: about 70 to 100 US dollars a month for 300 people, plus 250 if you connect your company's sign-in and directory through WorkOS. Estimate.
- You run it yourself. Nobody is on call for you, and there is no contract with whoever wrote it.
- Your tools stay where they are. If you stop, nothing has to be moved back.
- It has not been checked by an outside security firm, and only parts of it were tried with real accounts. See "What has not been tested".
- Start with one group and three tools for 30 days. The plan is at the end of this page.

## What it costs to run

Per month, in US dollars, before tax. The licences for Claude, ChatGPT or Cursor are not included.

| Service                          | What for                                    | 50 people  | 300 people | 900 people |
| -------------------------------- | ------------------------------------------- | ---------- | ---------- | ---------- |
| Convex                           | Database, server, address for AI apps       | 0 to 25    | 25         | 25 to 50   |
| Composio                         | Reaching cloud apps                         | 0 to 29    | 29 to 36   | 47 to 187  |
| Web host                         | The web pages                               | 15 to 20   | 15 to 20   | 15 to 20   |
| Resend                           | Emails about requests                       | 0          | 0 to 20    | 0 to 20    |
| **Without your company sign-in** |                                             | 15 to 75   | 70 to 100  | 85 to 280  |
| WorkOS single sign-on            | Sign in with your company's own login       | 125        | 125        | 125        |
| WorkOS directory sync            | People and groups come and go by themselves | 125        | 125        | 125        |
| **With both**                    |                                             | 265 to 325 | 320 to 350 | 335 to 530 |

The totals are rounded. One euro is counted as about 1.20 dollars for the web host.

How the estimate is made: 60% of the people have an AI app that does 20 actions on each of 21 working days. That makes 12,600 actions a month for 50 people, 75,600 for 300 and 226,800 for 900. Half of them go to cloud apps. One action causes about ten function calls in Convex and reads about 100 KB. If your people use it five times as much, Composio is the line that grows most.

What the vendors publish:

| Vendor   | Price on 26 December 2026                                                                                                                                                                                                                                                                                                                                                                                                                                    | Source                                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Convex   | Professional costs 25 dollars per developer and includes 25 million function calls, 50 GB of storage and 50 GB of database reading and writing. Starter costs 0 and includes 1 million calls. Above that you pay by use, 30% more in Ireland than in the USA. Daily backups need Professional.                                                                                                                                                               | [convex.dev/pricing](https://www.convex.dev/pricing), [regions](https://docs.convex.dev/production/regions), [backups](https://docs.convex.dev/database/backup-restore) |
| WorkOS   | Sign-in is free up to 1 million users a month. Single sign-on and directory sync cost 125 dollars each per connection, whatever the number of people. Your own domain on the sign-in page costs 99.                                                                                                                                                                                                                                                          | [workos.com/pricing](https://workos.com/pricing), [how connections are billed](https://workos.com/blog/estimate-sso-scim-costs)                                         |
| Composio | Hobby costs 0, Pro 29 dollars with 29 dollars of credit. Both include 100,000 calls a month, 20,000 of them through Composio's own sign-in for an app. After those, such a call costs 0.0005 dollars for most apps, 0.002 for Gmail or Slack and 0.01 for some others. With your own sign-in app the first 100,000 are included and then cost 0.0003 each. Not keeping inputs and results costs 0.0001 per call. The page announces that prices will change. | [composio.dev/pricing/platform](https://composio.dev/pricing/platform)                                                                                                  |
| Web host | Vercel Pro costs 20 dollars per developer. A small server at Hetzner in Germany with 2 GB costs 11.99 euros before tax.                                                                                                                                                                                                                                                                                                                                      | [vercel.com/pricing](https://vercel.com/pricing), [hetzner.com](https://www.hetzner.com/cloud/regular-performance/)                                                     |
| Resend   | 3,000 emails a month and 100 a day are free, 50,000 cost 20 dollars.                                                                                                                                                                                                                                                                                                                                                                                         | [resend.com/pricing](https://resend.com/pricing)                                                                                                                        |

What you can leave out: Composio if you only use tools inside your own network, Resend if owners look into the app themselves, and both WorkOS connections if you invite people by hand. Then someone has to pause people who leave.

## How many hours it takes

All estimates.

| Who                                 | Setting it up                                                       | Afterwards, with 300 people                                | Afterwards, with 900 people                                               |
| ----------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| Someone in IT who knows web hosting | 1 to 2 days, more if office tools are connected                     | 1 to 2 hours a week, and 1 to 2 hours a month for updates  | 3 to 5 hours a week, and 1 to 2 hours a month for updates                 |
| Admins together                     | Half a day to choose owners and groups, 1 to 2 days with 900 people | Part of the hours above                                    | Part of the hours above                                                   |
| Owner of a tool                     | 30 minutes to choose what AI apps may do                            | A few minutes per request                                  | A few minutes per request, up to 2 hours a week for a tool everyone wants |
| Each person                         | 5 to 10 minutes to connect an AI app                                | None                                                       | None                                                                      |
| Managing director                   | An hour to decide, with this page and "What we store"               | 15 minutes a quarter with the page "The last three months" | The same                                                                  |

With 900 people, connect the company directory. Pausing everyone who leaves by hand is what gets forgotten first.

## Who is responsible for what

| Who                                             | For what                                                                                                    |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Managing director                               | The decision, the contracts with the services, and the agreement with the works council                     |
| Admins, at least two                            | People, groups, settings, updates, backups, and requests nobody answers                                     |
| Owner of a tool                                 | Who can use it, which actions AI apps may do and which always need a yes, and if what they send is recorded |
| Each person                                     | What their AI app does with their access, and every change they said yes to                                 |
| Convex, WorkOS, Composio, Resend, your web host | Running their own service, as far as your contract with them says                                           |
| Whoever wrote this software                     | Nothing you could rely on in a contract. See "Who helps"                                                    |

Ask each service for a data processing agreement before real names go in. The page "What we store" in the app lists which service receives what. You can print it, in English and in German.

What people do is recorded with their name. What exactly an AI app sent, for example a customer’s name, is recorded too. For office tools the owner can switch that off, for a cloud app you choose when you add it. In Germany the works council usually has a say in that (§ 87 (1) no. 6 of the Works Constitution Act). This page is not legal advice.

## What has not been tested

- **Real accounts, only partly.** Most of the sign-in, the company directory, the cloud apps and the emails was tested with stand-ins that answer the way the vendors describe it. Expect to adjust things when you set it up.
- **AI apps.** Claude Code was tried for real. ChatGPT and Cursor were not.
- **Security.** No outside firm has checked the code or tried to break in. The rules for access have automatic tests, written by the people who wrote the rules.
- **Size.** Nobody has measured it with hundreds of people working at the same time.
- **Time.** No company has used it for months. What gets annoying after half a year, nobody knows.
- **People.** It was not tried with a real screen reader, and only on simulated phones.

If one of these matters to you, test it yourself before the pilot, or pay someone to do it.

## If someone breaks in

This app is one door to many tools. That makes things easy to see and to stop, and it makes the door worth breaking into. How bad it gets depends on what is stolen.

| What is stolen                                                            | What someone can do with it                                                                                                                      | What limits it                                                                                                                                                                                                |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The key or the connection of one AI app                                   | Look things up in every tool this person has open, and make changes that go ahead without asking                                                 | Changes that need a yes wait for the person in the browser. Too many calls in a short time are turned away. Everything is recorded with the person’s name.                                                    |
| The account of one person                                                 | The same, and also say yes to changes and connect more AI apps                                                                                   | Only what this person may do. Your own sign-in with a second factor is the best protection.                                                                                                                   |
| The account of an admin                                                   | Open tools for other people and groups, make more admins, open records with a reason, change settings                                            | An admin can’t open a tool for only themselves while there is another admin. Every step is under "Changes", other admins get an email about some of them, and records need a second yes if you named someone. |
| The key of the connector in your network                                  | Answer in the place of your office tools, and read what AI apps send to them                                                                     | It can’t start anything by itself. The computer it runs on is worth more, because the keys of your office tools are there.                                                                                    |
| Access to the server, meaning the Convex project or the keys stored there | Read everything this app keeps, with names. Change the rules. Use every cloud account people connected, without a yes and without a record here. | Nothing in this app. Give this access to two people at most, with a second factor.                                                                                                                            |
| Composio itself                                                           | Use the connected cloud accounts, and read what was sent and answered                                                                            | Nothing in this app. Connect only the apps you need, with accounts that can’t do more than necessary.                                                                                                         |

What is not there to steal in this app: passwords, readable personal keys, conversations with AI apps, and what tools answered, except for the last 15 minutes. Composio can keep what cloud apps answered for up to a year. Your tools and their data stay where they are.

What to do first, in this order:

1. Press "Pause all AI apps". It stops every AI app at once. People can go on working in the browser.
2. Pause the person or admin it is about, under Access. That ends their sign-in here and disconnects their AI apps.
3. If the server or a service could be affected: make new keys at Convex, WorkOS, Composio and Resend and delete the old ones, delete the connected accounts at Composio, and stop the connector.
4. Download "Changes" for the days in question and look for openings, new admins and new connections nobody can explain. Look at the affected tools themselves too. Actions are deleted after the number of days in your settings, so do this soon.
5. Tell your data protection officer. If personal data is affected, in the EU you may have to tell the authority within 72 hours (Art. 33 GDPR).

Before real names go in, decide who does this, and try step 1 once.

## What happens when something is down

| Down                          | What stops                                                                                                                                               | What still works                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Convex                        | AI apps can’t use or ask for anything here. Office tools that check access here let nobody in.                                                           | Your tools themselves, for everyone who signs in to them directly |
| Web host                      | Nobody can answer requests or say yes to a change, so changes that need a yes don’t happen                                                               | AI apps can look things up in tools that are open                 |
| WorkOS                        | Nobody can sign in anew, and AI apps that sign in through the browser stop soon. People and groups are not updated, and nobody is removed because of it. | AI apps with a personal key                                       |
| Composio                      | Actions in cloud apps fail and say so                                                                                                                    | Office tools, requests, and the cloud apps themselves             |
| The connector in your network | Actions in office tools fail after about 20 seconds and say so                                                                                           | Everything else                                                   |
| Resend                        | Emails about requests are missing                                                                                                                        | The requests are still in the app                                 |

If a change was on its way when something broke, the record says that it is not clear if it went through, and nobody is told that it worked.

What the vendors promise: Convex gives a guarantee on running time only with Business or Enterprise, from 2,500 dollars a month. WorkOS and Composio give one only with their larger contracts. With the prices above you have no such guarantee.

## How to leave with your data

1. Run `npx convex export --prod --path .` with access to your deployment. You get a ZIP file with every table: people, groups, access, requests, changes and the actions that are still kept.
2. Pause the tools in the app, or tell people to remove the address from their AI apps. Their tools keep working, because the access they have in the tools themselves was never touched.
3. In office tools that ask this app who may come in, switch back to their own check first. Otherwise nobody gets in.
4. Stop the connector, then delete the project at Composio, the environment at WorkOS and the deployment at Convex. Composio can keep inputs and results for up to a year unless that is switched off, so ask for deletion.

The code is yours to keep and change. Convex can also be run on your own server, but this app has not been tried that way.

## Who helps

Nobody is on call. This is open source: you can report a problem on [GitHub](https://github.com/RaphaelMitas/knowledge-library/issues), and someone may fix it or not. If your work stops when this app stops, have someone in your company or a service provider who can read TypeScript, and who has looked at the code before you start.

## A pilot of 30 days

One group, three tools, one page of numbers. Under "This week" the button "Set up a pilot" opens the tools and gives you the message to send. It does not take away what people can already do, and it says so. "End the pilot" shows the result on one page to print, where you write down the decision.

| When   | What                                                                                                                                                                                                                                                                                                                                                            |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Before | Choose a group of ten people or more who already work with the same tools. Take one tool they look things up in every day, one where they change something small, and one that needs a request. Talk to the works council. Write down how long a request for access takes today, under "The last three months". The pilot page shows it next to the new number. |
| Day 1  | Open the tools for looking things up only. Send the message. Sit with two people while they connect.                                                                                                                                                                                                                                                            |
| Week 1 | Answer every request on the same day. If someone needs something only once, allow only that. Ask what did not work.                                                                                                                                                                                                                                             |
| Week 2 | Open changes in one tool. Keep the check for everything that costs money or that a customer sees.                                                                                                                                                                                                                                                               |
| Week 3 | Look at "The last three months" and at "What AI apps can change here" with the owner of each tool.                                                                                                                                                                                                                                                              |
| Day 30 | Print the page behind "End the pilot". Decide: go on, change something, or stop. If you stop, the app can close what the pilot opened. What someone changed since, for example in week 2, stays open until you close it yourself.                                                                                                                               |

What to measure, and where:

- How many of the group used it. "This week" shows it for groups of ten or more, once five have joined in, so nobody can be picked out.
- How long people waited for a yes, against the time you wrote down before. The page shows it once five people got a yes.
- How many changes were confirmed, and how many the person stopped. If one in four is stopped, find out why before you open more.
- Ask five people: which task did you stop doing by hand? The app can’t know that.

Good reasons to stop: fewer than half of the group used it after two weeks of help, a tool owner can’t say what an action does, or something was changed that nobody wanted.
