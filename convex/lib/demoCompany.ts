import type { Infer } from 'convex/values';
import type { actionCheck } from '../schema';
import type { Level } from './access';

export const DEMO_OFFICE = 'Demo office';
export const DEMO_DOCK = 'dock';

type DemoPerson = { key: string; name: string; team: string; isAdmin: boolean; role?: string };

type DemoAction = {
  name: string;
  title: string;
  description: string;
  level: Level;
  check: Infer<typeof actionCheck>;
  confirmLabel?: string;
  input: {
    properties: Record<string, { type: 'string' | 'number'; description: string; format?: 'email'; pattern?: string }>;
    required: string[];
  };
};

type DemoTool = {
  slug: string;
  name: string;
  description: string;
  words: string;
  examples: string[];
  owner: string;
  kind: 'sample' | 'intranet';
  browser: 'linked' | 'none';
  allowGroups: boolean;
  grants: { to: string; level: Level }[];
  usage: { uses: number; people: number; agents: Record<string, number> };
  actions: DemoAction[];
};

const text = (description: string) => ({ type: 'string' as const, description });

export const demoPeople: DemoPerson[] = [
  { key: 'mira', name: 'Mira Adler', team: 'Support', isAdmin: false, role: 'Needs a refund made' },
  { key: 'selin', name: 'Selin Kaya', team: 'Finance', isAdmin: false, role: 'Owns Billing admin' },
  { key: 'jonas', name: 'Jonas Weil', team: 'IT', isAdmin: true, role: 'Runs access for the company' },
  { key: 'tomasz', name: 'Tomasz Brandt', team: 'Hardware', isAdmin: false, role: 'Owns the intranet tools' },
  { key: 'noor', name: 'Noor Haddad', team: 'Operations', isAdmin: false, role: 'New here, has almost nothing' },
  { key: 'lena', name: 'Lena Okafor', team: 'Support', isAdmin: false },
  { key: 'karla', name: 'Karla Voss', team: 'Support', isAdmin: false },
  { key: 'priya', name: 'Priya Nair', team: 'Product', isAdmin: false },
  { key: 'ines', name: 'Ines Faro', team: 'Hardware', isAdmin: false },
  { key: 'omar', name: 'Omar Nasser', team: 'Hardware', isAdmin: false },
  { key: 'greta', name: 'Greta Lind', team: 'Finance', isAdmin: false },
  { key: 'paul', name: 'Paul Ziegler', team: 'Operations', isAdmin: false },
];

export const demoGroups: { key: string; name: string; team?: string; manager?: string; members: string[] }[] = [
  { key: 'support', name: 'Support', team: 'Support', members: [] },
  { key: 'finance', name: 'Finance', team: 'Finance', members: [] },
  { key: 'hardware', name: 'Hardware', team: 'Hardware', members: [] },
  { key: 'operations', name: 'Operations', team: 'Operations', members: [] },
  { key: 'crew', name: 'Dock help', manager: 'mira', members: ['mira', 'lena', 'ines', 'omar'] },
];

export const demoTools: DemoTool[] = [
  {
    slug: 'tickets',
    name: 'Tickets',
    description: 'Report problems and see what is being worked on.',
    words: 'problem, broken, bug, report, issue, task, help',
    examples: ['Create a ticket: dock 14 is offline.', 'Is anyone working on the wrong station name in the app?'],
    owner: 'priya',
    kind: 'sample',
    browser: 'linked',
    allowGroups: true,
    grants: [{ to: 'everyone', level: 'change' }],
    usage: { uses: 2140, people: 12, agents: { Claude: 1310, Browser: 560, Cursor: 270 } },
    actions: [
      {
        name: 'find_tickets',
        title: 'Find tickets',
        description: 'Search open tickets by words in the title.',
        level: 'look',
        check: 'run',
        input: { properties: { words: text('Words to look for. Leave empty for all.') }, required: [] },
      },
      {
        name: 'create_ticket',
        title: 'Create a ticket',
        description: 'Create a ticket for a problem or a task.',
        level: 'change',
        check: 'run',
        input: { properties: { title: text('Short title'), detail: text('What happened') }, required: ['title'] },
      },
    ],
  },
  {
    slug: 'rider',
    name: 'Rider accounts',
    description: 'Riders, their rides and contact details.',
    words: 'customer, client, trip, bike, address, contact, email, phone',
    examples: [
      'Who had ride 88213, and how long did it take?',
      'Change the email of Jule Peters to jule@peters.example.',
    ],
    owner: 'lena',
    kind: 'sample',
    browser: 'linked',
    allowGroups: true,
    grants: [
      { to: 'support', level: 'change' },
      { to: 'lena', level: 'change' },
    ],
    usage: { uses: 1312, people: 6, agents: { Browser: 800, Claude: 512 } },
    actions: [
      {
        name: 'find_ride',
        title: 'Look up a ride',
        description: 'Find a ride by its number.',
        level: 'look',
        check: 'run',
        input: { properties: { ride: text('Ride number') }, required: ['ride'] },
      },
      {
        name: 'edit_rider_email',
        title: 'Change a rider’s email',
        description: 'Change the email address of a rider.',
        level: 'change',
        check: 'ask',
        confirmLabel: 'Change the email of {rider} to {email}',
        input: {
          properties: { rider: text('Full name'), email: { ...text('New email address'), format: 'email' as const } },
          required: ['rider', 'email'],
        },
      },
    ],
  },
  {
    slug: 'billing',
    name: 'Billing admin',
    description: 'Payments, invoices and refunds.',
    words: 'money back, refund, paid, pay, charged twice, credit card, price, bill',
    examples: ['How much was paid for ride 88213?', 'Refund ride 88213 to Jule Peters.'],
    owner: 'selin',
    kind: 'sample',
    browser: 'linked',
    allowGroups: true,
    grants: [{ to: 'finance', level: 'change' }],
    usage: { uses: 486, people: 5, agents: { Claude: 300, Browser: 186 } },
    actions: [
      {
        name: 'find_payment',
        title: 'Look up payments',
        description: 'Find the payment for a ride, including the amount and the rider.',
        level: 'look',
        check: 'run',
        input: { properties: { ride: text('Ride number') }, required: ['ride'] },
      },
      {
        name: 'create_refund',
        title: 'Issue refunds',
        description: 'Refund a ride to the card it was paid with.',
        level: 'change',
        check: 'always',
        confirmLabel: 'Refund €{amount} to {rider}',
        input: {
          properties: {
            ride: text('Ride number'),
            rider: text('Name of the rider'),
            amount: { ...text('Amount in euros, for example 14.20'), pattern: '^\\d+([.,]\\d{1,2})?$' },
          },
          required: ['ride', 'rider', 'amount'],
        },
      },
    ],
  },
  {
    slug: DEMO_DOCK,
    name: 'Dock console',
    description: 'See and restart the docks.',
    words: 'station, lock, stuck, offline, reboot, bike stand',
    examples: ['Is dock 14 online?', 'Restart dock 14.'],
    owner: 'tomasz',
    kind: 'intranet',
    browser: 'linked',
    allowGroups: true,
    grants: [
      { to: 'hardware', level: 'change' },
      { to: 'crew', level: 'look' },
    ],
    usage: { uses: 97, people: 3, agents: { Cursor: 60, Browser: 37 } },
    actions: [
      {
        name: 'dock_status',
        title: 'See dock status',
        description: 'Check whether a dock is online and locks correctly.',
        level: 'look',
        check: 'run',
        input: { properties: { dock: text('Dock number') }, required: ['dock'] },
      },
      {
        name: 'restart_dock',
        title: 'Restart a dock',
        description: 'Restart a dock. It is offline for about a minute.',
        level: 'change',
        check: 'ask',
        confirmLabel: 'Restart dock {dock}',
        input: { properties: { dock: text('Dock number') }, required: ['dock'] },
      },
    ],
  },
  {
    slug: 'stock',
    name: 'Warehouse stock',
    description: 'Spare parts and where they are.',
    words: 'inventory, storage, shelf, repair, material',
    examples: ['How many brake cables are left?', 'Book out 2 dock lock motors.'],
    owner: 'tomasz',
    kind: 'sample',
    browser: 'linked',
    allowGroups: false,
    grants: [
      { to: 'tomasz', level: 'change' },
      { to: 'omar', level: 'look' },
    ],
    usage: { uses: 41, people: 2, agents: { Browser: 41 } },
    actions: [
      {
        name: 'find_part',
        title: 'See stock',
        description: 'Check how many of a part are left.',
        level: 'look',
        check: 'run',
        input: { properties: { part: text('Part name') }, required: ['part'] },
      },
      {
        name: 'book_part',
        title: 'Book stock in and out',
        description: 'Add or remove parts.',
        level: 'change',
        check: 'ask',
        confirmLabel: 'Book {amount} of {part}',
        input: {
          properties: { part: text('Part name'), amount: { type: 'number', description: 'Negative to take out' } },
          required: ['part', 'amount'],
        },
      },
    ],
  },
];

export const demoRecords = [
  { slug: 'dock', title: '3', detail: 'Main station, online, locks correctly.' },
  { slug: 'dock', title: '7', detail: 'River bridge, online, locks correctly.' },
  { slug: 'dock', title: '14', detail: 'Market square, offline, did not lock at the last return.' },
  { slug: 'tickets', title: 'Dock 14 offline', detail: 'Reported by Support, Hardware is on it.' },
  { slug: 'tickets', title: 'App shows the wrong station name', detail: 'Planned for next week.' },
  { slug: 'rider', title: '88213', detail: 'Jule Peters, 14 December, dock 14, 38 minutes. The dock never locked.' },
  { slug: 'rider', title: '88190', detail: 'Amir Sadeghi, 13 December, dock 3, 12 minutes.' },
  { slug: 'billing', title: '88213', detail: 'Jule Peters, 14.20 euros, paid by card.' },
  { slug: 'billing', title: '88190', detail: 'Amir Sadeghi, 4.80 euros, paid by card.' },
  { slug: 'billing', title: '88164', detail: 'Nora Blum, 12.50 euros, paid by card.' },
  { slug: 'billing', title: '88121', detail: 'Theo Marten, 120.00 euros, paid by card. Deposit for a group ride.' },
  { slug: 'stock', title: 'Brake cable', detail: '42 left, shelf B3' },
  { slug: 'stock', title: 'Dock lock motor', detail: '3 left, shelf A1' },
];

export const demoAttempt = {
  label: 'Refund €4.80 to Amir Sadeghi',
  input: '{"amount":"4.80","ride":"88190","rider":"Amir Sadeghi"}',
};

export const demoRefunds: { daysAgo: number; refunds: [amount: string, rider: string][] }[] = [
  {
    daysAgo: 23,
    refunds: [
      ['4.80', 'Pia Lorenz'],
      ['9.60', 'Ben Auer'],
      ['22.00', 'Carla Neri'],
    ],
  },
  {
    daysAgo: 22,
    refunds: [
      ['12.40', 'Emil Roth'],
      ['6.20', 'Dana Wirth'],
      ['31.50', 'Luis Ferro'],
    ],
  },
  {
    daysAgo: 20,
    refunds: [
      ['3.10', 'Ada Kern'],
      ['380.00', 'Kite Travel'],
      ['18.90', 'Ravi Menon'],
    ],
  },
  {
    daysAgo: 19,
    refunds: [
      ['7.40', 'Tess Vogel'],
      ['26.00', 'Owen Hale'],
      ['14.20', 'Mia Stern'],
      ['9.90', 'Jan Falk'],
    ],
  },
  {
    daysAgo: 17,
    refunds: [
      ['5.50', 'Lea Brandl'],
      ['42.00', 'Hugo Prinz'],
      ['11.80', 'Sara Iqbal'],
    ],
  },
  {
    daysAgo: 16,
    refunds: [
      ['28.00', 'Finn Adler'],
      ['28.00', 'Finn Adler'],
      ['8.30', 'Vera Hahn'],
    ],
  },
  {
    daysAgo: 14,
    refunds: [
      ['16.70', 'Nils Berger'],
      ['4.10', 'Rosa Lind'],
      ['35.00', 'Ivo Danner'],
    ],
  },
  {
    daysAgo: 13,
    refunds: [
      ['19.40', 'Marta Zell'],
      ['6.90', 'Kim Sauer'],
      ['13.60', 'Leo Pape'],
      ['24.50', 'Aylin Demir'],
    ],
  },
  {
    daysAgo: 11,
    refunds: [
      ['10.20', 'Paula Rink'],
      ['47.90', 'Georg Haas'],
      ['7.70', 'Zoe Martin'],
    ],
  },
  {
    daysAgo: 9,
    refunds: [
      ['4.80', 'Anton Rief'],
      ['12.00', 'Celia Moor'],
      ['9.10', 'Noah Beck'],
      ['15.30', 'Ella Thoma'],
      ['6.60', 'Max Oster'],
      ['21.00', 'Yara Klein'],
    ],
  },
  {
    daysAgo: 7,
    refunds: [
      ['17.20', 'Otto Senn'],
      ['5.90', 'Lina Graf'],
      ['33.40', 'Samir Aziz'],
    ],
  },
  {
    daysAgo: 6,
    refunds: [
      ['120.00', 'Hill School'],
      ['8.80', 'Uma Reiter'],
      ['11.10', 'Jakob Wolff'],
    ],
  },
  {
    daysAgo: 4,
    refunds: [
      ['14.90', 'Hanna Ebert'],
      ['29.00', 'Milan Horak'],
      ['7.20', 'Fee Janssen'],
    ],
  },
  {
    daysAgo: 3,
    refunds: [
      ['23.60', 'Tom Riedel'],
      ['5.40', 'Inga Holm'],
      ['39.00', 'Paolo Conti'],
    ],
  },
  {
    daysAgo: 2,
    refunds: [
      ['12.80', 'Rita Song'],
      ['9.30', 'Alex Dorn'],
      ['18.10', 'Clara Fuchs'],
    ],
  },
];

export const demoChanges = [
  { actor: 'jonas', tool: 'rider', detail: 'Owner: Jonas Weil, now Lena Okafor' },
  { actor: 'selin', tool: 'billing', detail: 'Issue refunds: ask the person first, now always ask' },
] as const;

export const demoWishes = [
  {
    person: 'paul',
    supporters: ['noor'],
    text: 'A shared calendar for the repair vans, so we stop booking them twice.',
  },
];

export const demoTimeBefore = 'about 3 days, with a ticket to IT';

export const demoEarlierUsage: Record<string, DemoTool['usage'][]> = {
  tickets: [
    { uses: 1620, people: 11, agents: { Claude: 880, Browser: 590, Cursor: 150 } },
    { uses: 1010, people: 8, agents: { Browser: 640, Claude: 310, Cursor: 60 } },
  ],
  rider: [
    { uses: 1180, people: 6, agents: { Browser: 820, Claude: 360 } },
    { uses: 1095, people: 5, agents: { Browser: 905, Claude: 190 } },
  ],
  billing: [
    { uses: 402, people: 5, agents: { Claude: 214, Browser: 188 } },
    { uses: 371, people: 4, agents: { Browser: 283, Claude: 88 } },
  ],
  dock: [
    { uses: 71, people: 3, agents: { Cursor: 40, Browser: 31 } },
    { uses: 58, people: 3, agents: { Browser: 40, Cursor: 18 } },
  ],
  stock: [
    { uses: 38, people: 2, agents: { Browser: 38 } },
    { uses: 44, people: 2, agents: { Browser: 44 } },
  ],
};

export const demoCounts = [
  {
    people: { use: 12, agent: 7, change: 6, yes: 5 },
    change: { confirmed: 48, direct: 167, stopped: 5, expired: 4, refused: 11 },
    yes: { 15: 3, 60: 3, 240: 1, 1440: 1 },
  },
  {
    people: { use: 11, agent: 6, change: 5, yes: 5 },
    change: { confirmed: 31, direct: 118, stopped: 4, expired: 3, refused: 9 },
    yes: { 15: 2, 60: 4, 240: 2, 1440: 2 },
  },
  {
    people: { use: 9, agent: 5, change: 5, yes: 5 },
    change: { confirmed: 9, direct: 41, stopped: 2, expired: 3, refused: 6 },
    yes: { 15: 1, 60: 2, 240: 3, 1440: 3, 2880: 1 },
  },
];

export const demoStatements = {
  monthlyCost: 'about €90, and two hours of work for IT',
  workStopped: 'copying ride numbers from one window to the other',
};

export const demoPilot = {
  groupName: 'First users',
  people: 11,
  tool: 'tickets',
  startedDaysAgo: 75,
  endedDaysAgo: 45,
  decision: 'goOn' as const,
  words: 'Tickets are written while the problem is still in front of us, so everyone gets it now.',
  joined: { count: 6, total: 11, isAtLeast: false },
  answered: { minutes: 240, count: 9 },
  changes: { confirmed: 12, direct: 46, stopped: 2, expired: 1, refused: 4 },
};
