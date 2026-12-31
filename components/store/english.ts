import { plural } from '@/convex/lib/describe';
import { visibilityWords } from '@/lib/visibility';
import { whoSeesMe } from '@/lib/whoSees';
import { joinWords } from '@/lib/words';
import type { StoreFacts, StoreText } from './facts';

export const inEnglish = (facts: StoreFacts): StoreText => ({
  title: 'What we store',
  intro: `What this app keeps about people at ${facts.companyName}, and who can see it.`,
  recorded: {
    title: 'What is recorded',
    points: [
      'Each use of a tool, through which AI app or in the browser, and each try by an AI app that was not allowed: who, which action, when, how it ended, and when you said yes. What you do on a tool’s own website is not recorded here, only that you opened it from this app, and not even that for cloud apps.',
      'What was sent, for example a ride number, and the reason the AI app gave for a change. Things that look like passwords, keys or card numbers are hidden. The owner of a tool can switch off what was sent. For a cloud app, whoever adds it chooses at the start.',
      'Requests: the reason, what the AI app tried to do, questions and answers, who decided, and what they wrote. Also an okay for one single action, what it was for, and whether it was used.',
      'Tables that someone pasted in here: everything in them, who pasted them and when. Columns that were left out are never sent to us. Changing the table here in the browser is recorded like any other use, with the old and the new value.',
      'Wishes for new tools: what you wrote, who else wants it, and the answer.',
      'Changes to access, groups, tools, stand-ins and settings, who made them, and whom they are about.',
      'Your name, work email, team, groups, the ID of your WorkOS account, whether you are an admin or paused, and who stands in for you and until when.',
      'Your connected AI apps: their names, the names of your personal keys, when each was last used, and what you let them do in each tool. Also when one was paused because it looked stuck.',
      'If you turn on messages: the address your browser gave us for each device, its name, for example “Chrome on Mac”, and if a message may say what it is about. That you turned them on, off or changed them, when and on which device stays with the changes above.',
      'Numbers without names: how often each tool is used per month and through which AI apps, and how many requests and changes there were. Until the month ends, we also keep who used which tool, and who used an AI app, tried to change something with it, or had a request opened. While a pilot runs, we keep the same for its group and its tools until it ends. That is only for counting people.',
      'The result of a pilot: the group, its size, the tools, numbers without names, the decision, and which admin wrote it down.',
      'When someone opens your record or looks into what happened in a tool: who, when, why, what they looked for, and who agreed to it.',
    ],
  },
  notRecorded: {
    title: 'What is not recorded',
    points: [
      'What a tool answered, except a short error message.',
      'Who looked at a pasted table here in the browser. Looking things up through an AI app is recorded.',
      'Your conversations with an AI app.',
      'Passwords. Your personal keys are stored so that nobody can read them, not even an admin.',
    ],
  },
  whoSees: {
    title: 'Who can see it',
    points: [
      whoSeesMe,
      `Admins can open your whole record. ${facts.admins.length === 1 ? 'The only admin is' : 'The admins are'} ${joinWords(facts.admins)}.`,
      'When something went wrong in a tool, its owner or an admin can look for it by words, for at most 7 days, with a reason. They see who did what fits, for 30 minutes. If you are among them, you find it in My activity.',
      facts.guardian
        ? `${facts.guardian} has to agree each time before anyone opens a record or looks into a tool. Nobody can look alone, and only with a yes from ${facts.guardian} can this rule end.`
        : 'The company can name a second person, for example from the works council, who has to agree each time. Right now nobody is named, so one admin or owner can look alone.',
      'The owner of a tool, their stand-in and admins see who can use it, and the requests for it. The owner does not see what you did with it in any other way.',
      'One exception, without names: when the owner sets a limit, for example “refunds up to 50 euros”, they see the amount and the time of the last 50 uses by AI apps and those of the day before, and how much went ahead in the last 24 hours, but not who it was or what for. If you ask for one that does not fit, they read which part of the limit it is, and how much already went to the same customer, but not through whom.',
      'Admins see if you have signed in here yet, all changes to access and settings, which AI apps you connected and when each was last used, when you let one do something without asking, and wishes for new tools.',
      'What is in a pasted table: everyone it was opened for. Its name and what its owner says it is for: everyone who can sign in here, and their AI apps.',
      'Everyone who can sign in here can look up your name, team, work email and groups.',
      `${visibilityWords[facts.usageVisibility]} can see the usage numbers. Tools that fewer than 5 people used show no numbers.`,
      'Whoever runs the server can read the database directly. This app does not record that.',
    ],
  },
  howLong: {
    title: 'How long',
    points: [
      `Your activity is deleted after ${plural(facts.retentionDays, 'day', 'days')}, and so are AI apps you signed in with but did not use for that long. A shorter time is announced 7 days before it starts.`,
      'While an action runs or waits for your yes, its details may be held in full. The same goes for an action you asked for, until 10 minutes after the answer, or until 15 minutes after the okay for it was used. If it needed your yes, the details and the answer are deleted 15 minutes after it is over.',
      'What is in a pasted table stays until the person who runs it or an admin removes the table, or replaces it with a newer version.',
      'A device that gets messages stays until 10 minutes after you stop it or sign out there, so that it can get a last message about that. It also goes when your access is paused or it can no longer be reached. What a message says is put together when it is sent and not kept.',
      'Requests, wishes, changes, who looked at your record, the names of your keys and the numbers without names stay. They also stay if you leave, together with your name.',
    ],
  },
  services: {
    title: 'Which outside services get something',
    receives: [
      {
        name: 'Convex',
        what: 'A cloud service that runs our database and server, so it holds everything listed on this page.',
      },
      {
        name: 'WorkOS',
        what: 'A sign-in service. Gets your name, your work email, when you sign in, and which AI apps you connected through the browser. It also passes on people and groups from the company directory.',
      },
      ...(facts.usesComposio
        ? [
            {
              name: 'Composio',
              what: 'Reaches cloud apps for you. Gets what AI apps send to them and what comes back, and keeps it for up to a year unless that is switched off there. It also holds the connection to your account in each app.',
            },
          ]
        : []),
      ...(facts.sendsEmail
        ? [
            {
              name: 'Resend',
              what: 'Sends our emails, for example about requests and pauses. Gets your email address and the text of the email.',
            },
          ]
        : []),
      {
        name: 'Your browser’s maker',
        what: 'Only if you turn on messages. Google, Apple, Mozilla or Microsoft brings them to your device and sees that this app sent you one, and when. The words are sealed, so only your device can read them.',
      },
    ],
    note: 'The AI app you use is not part of this app. What it keeps depends on that app and its settings.',
  },
});
