import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export const level = v.union(v.literal('look'), v.literal('change'));

export const subject = v.union(
  v.object({ type: v.literal('everyone') }),
  v.object({ type: v.literal('group'), id: v.id('groups') }),
  v.object({ type: v.literal('person'), id: v.id('people') }),
);

export const actionCheck = v.union(
  v.literal('run'),
  v.literal('limit'),
  v.literal('ask'),
  v.literal('always'),
  v.literal('people'),
);

export const actionLimit = v.object({ field: v.string(), amount: v.number(), perDay: v.number(), total: v.number() });

const counted = v.object({
  field: v.string(),
  amount: v.nullable(v.number()),
  about: v.nullable(v.array(v.object({ field: v.string(), value: v.string() }))),
});

export const actionChoices = v.array(v.object({ remoteName: v.string(), level, check: actionCheck }));

export const agentChoice = v.union(v.literal('run'), v.literal('ask'), v.literal('never'));

export const agent = v.object({ name: v.string(), verified: v.boolean(), keyId: v.optional(v.id('agentKeys')) });

export const door = v.union(v.literal('agent'), v.literal('browser'));

export const usageVisibility = v.union(v.literal('admins'), v.literal('owners'), v.literal('everyone'));

export const pilotDecision = v.union(v.literal('goOn'), v.literal('change'), v.literal('stop'));

export const callStatus = v.union(
  v.literal('waiting'),
  v.literal('running'),
  v.literal('done'),
  v.literal('failed'),
  v.literal('stopped'),
  v.literal('refused'),
  v.literal('expired'),
  v.literal('unknown'),
);

export const deed = v.union(v.literal('use'), v.literal('agent'), v.literal('change'), v.literal('yes'));

export const eventKind = v.union(
  v.literal('access.opened'),
  v.literal('access.closed'),
  v.literal('request.made'),
  v.literal('request.approved'),
  v.literal('request.declined'),
  v.literal('request.withdrawn'),
  v.literal('request.changed'),
  v.literal('group.created'),
  v.literal('group.changed'),
  v.literal('group.removed'),
  v.literal('group.joined'),
  v.literal('group.left'),
  v.literal('tool.added'),
  v.literal('tool.changed'),
  v.literal('person.changed'),
  v.literal('record.opened'),
  v.literal('settings.changed'),
  v.literal('agents.paused'),
  v.literal('agents.resumed'),
  v.literal('agent.looped'),
  v.literal('agent.disconnected'),
  v.literal('key.created'),
  v.literal('key.revoked'),
  v.literal('connector.changed'),
  v.literal('standin.changed'),
  v.literal('pass.given'),
  v.literal('pass.used'),
  v.literal('record.asked'),
  v.literal('record.answered'),
  v.literal('wish.made'),
  v.literal('wish.answered'),
);

export default defineSchema({
  settings: defineTable({
    companyName: v.string(),
    emailDomains: v.array(v.string()),
    usageVisibility,
    retentionDays: v.number(),
    setupDone: v.boolean(),
    directorySyncedAt: v.optional(v.number()),
    directoryError: v.optional(v.string()),
    directoryAlertedAt: v.optional(v.number()),
    directoryFailingSince: v.optional(v.number()),
    agentsPaused: v.optional(v.object({ by: v.id('people'), at: v.number(), reason: v.string() })),
    recordGuardianId: v.optional(v.id('people')),
    guardianEnd: v.optional(v.object({ by: v.id('people'), at: v.number() })),
    retentionCut: v.optional(v.object({ days: v.number(), at: v.number() })),
    requestTimeBefore: v.optional(v.string()),
    monthlyCost: v.optional(v.string()),
    workStopped: v.optional(v.string()),
    pilot: v.optional(
      v.object({
        groupId: v.id('groups'),
        toolIds: v.array(v.id('tools')),
        startedAt: v.number(),
        opened: v.optional(
          v.array(
            v.object({
              grantId: v.id('grants'),
              toolId: v.id('tools'),
              before: v.union(level, v.null()),
              set: v.optional(v.object({ level, by: v.id('people') })),
            }),
          ),
        ),
      }),
    ),
  }),

  pilots: defineTable({
    groupId: v.id('groups'),
    groupName: v.string(),
    people: v.number(),
    tools: v.array(v.object({ slug: v.string(), name: v.string() })),
    startedAt: v.number(),
    endedAt: v.number(),
    endedBy: v.id('people'),
    decision: pilotDecision,
    words: v.string(),
    closed: v.array(v.string()),
    joined: v.union(v.object({ count: v.number(), total: v.number(), isAtLeast: v.boolean() }), v.null()),
    answered: v.union(v.object({ minutes: v.union(v.number(), v.null()), count: v.number() }), v.null()),
    changes: v.union(
      v.object({
        confirmed: v.number(),
        direct: v.number(),
        stopped: v.number(),
        expired: v.number(),
        refused: v.number(),
      }),
      v.null(),
    ),
  }).index('by_end', ['endedAt']),

  people: defineTable({
    subject: v.optional(v.string()),
    email: v.string(),
    name: v.string(),
    team: v.optional(v.string()),
    status: v.union(v.literal('active'), v.literal('suspended')),
    isAdmin: v.boolean(),
    directoryId: v.optional(v.string()),
    directoryUserId: v.optional(v.string()),
    suspendedByDirectory: v.optional(v.boolean()),
    standIn: v.optional(v.object({ personId: v.id('people'), until: v.number(), since: v.optional(v.number()) })),
    awaySince: v.optional(v.number()),
    agentsStoppedAt: v.optional(v.number()),
    adminChangedAt: v.optional(v.number()),
  })
    .index('by_subject', ['subject'])
    .index('by_email', ['email'])
    .index('by_directory_user', ['directoryUserId'])
    .index('by_status', ['status', 'name'])
    .index('by_name', ['name'])
    .index('by_admin', ['isAdmin', 'status'])
    .index('by_admin_change', ['adminChangedAt'])
    .index('by_stand_in', ['standIn.personId'])
    .searchIndex('search_name', { searchField: 'name', filterFields: ['status'] })
    .searchIndex('search_email', { searchField: 'email', filterFields: ['status'] })
    .searchIndex('search_team', { searchField: 'team', filterFields: ['status'] }),

  groups: defineTable({
    name: v.string(),
    source: v.union(v.literal('directory'), v.literal('local')),
    status: v.union(v.literal('active'), v.literal('archived')),
    externalId: v.optional(v.string()),
    managerId: v.optional(v.id('people')),
  })
    .index('by_external', ['externalId'])
    .index('by_status', ['status']),

  memberships: defineTable({
    groupId: v.id('groups'),
    personId: v.id('people'),
  })
    .index('by_group', ['groupId', 'personId'])
    .index('by_person', ['personId']),

  groupIncludes: defineTable({
    groupId: v.id('groups'),
    includedId: v.id('groups'),
  })
    .index('by_group', ['groupId', 'includedId'])
    .index('by_included', ['includedId']),

  tools: defineTable({
    slug: v.string(),
    name: v.string(),
    description: v.string(),
    ownerId: v.id('people'),
    kind: v.union(v.literal('sample'), v.literal('cloud'), v.literal('intranet'), v.literal('table')),
    status: v.union(v.literal('draft'), v.literal('active'), v.literal('paused'), v.literal('removed')),
    allowGroups: v.boolean(),
    logInputs: v.boolean(),
    browser: v.union(v.literal('linked'), v.literal('own'), v.literal('here'), v.literal('none')),
    webUrl: v.optional(v.string()),
    keyHash: v.optional(v.string()),
    toolkit: v.optional(v.string()),
    account: v.optional(v.union(v.literal('personal'), v.literal('shared'))),
    connectorId: v.optional(v.id('connectors')),
    words: v.optional(v.string()),
    examples: v.optional(v.array(v.string())),
    pausedByAdmin: v.optional(v.boolean()),
    newComputer: v.optional(v.object({ by: v.id('people'), at: v.number() })),
    isOffline: v.optional(v.boolean()),
    handedOver: v.optional(v.object({ from: v.id('people'), at: v.number() })),
  })
    .index('by_slug', ['slug'])
    .index('by_owner', ['ownerId'])
    .index('by_status', ['status', 'kind'])
    .index('by_key', ['keyHash'])
    .index('by_connector', ['connectorId']),

  actions: defineTable({
    toolId: v.id('tools'),
    name: v.string(),
    title: v.string(),
    description: v.string(),
    level,
    check: actionCheck,
    limit: v.optional(actionLimit),
    enabled: v.boolean(),
    inputSchema: v.string(),
    remoteName: v.string(),
    confirmLabel: v.optional(v.string()),
    ofTable: v.optional(v.literal(true)),
  })
    .index('by_tool', ['toolId', 'name'])
    .searchIndex('search_title', { searchField: 'title', filterFields: ['enabled', 'ofTable'] }),

  grants: defineTable({
    toolId: v.id('tools'),
    subject,
    level,
    openedBy: v.id('people'),
    selfApproved: v.optional(v.boolean()),
    requestId: v.optional(v.id('requests')),
  })
    .index('by_tool', ['toolId', 'subject'])
    .index('by_subject', ['subject', 'toolId']),

  requests: defineTable({
    personId: v.id('people'),
    toolId: v.id('tools'),
    level,
    reason: v.string(),
    agent: v.optional(v.string()),
    typedByPerson: v.optional(v.boolean()),
    status: v.union(v.literal('waiting'), v.literal('approved'), v.literal('declined'), v.literal('withdrawn')),
    decidedBy: v.optional(v.id('people')),
    decidedFor: v.optional(v.id('people')),
    decidedAt: v.optional(v.number()),
    note: v.optional(v.string()),
    openedLevel: v.optional(level),
    openedFor: v.optional(subject),
    openedOnce: v.optional(v.boolean()),
    beyondLimit: v.optional(v.string()),
    heldBefore: v.optional(v.union(level, v.null())),
    grantBefore: v.optional(
      v.object({
        openedBy: v.id('people'),
        selfApproved: v.optional(v.boolean()),
        requestId: v.optional(v.id('requests')),
      }),
    ),
    forAsker: v.optional(v.boolean()),
    takenBack: v.optional(v.object({ by: v.id('people'), at: v.number() })),
    seenAt: v.optional(v.number()),
    attempt: v.optional(
      v.object({ actionId: v.id('actions'), input: v.string(), label: v.string(), agent: v.optional(agent) }),
    ),
    earlier: v.optional(
      v.array(
        v.object({
          level,
          reason: v.string(),
          agent: v.optional(v.string()),
          at: v.number(),
          wanted: v.optional(v.string()),
        }),
      ),
    ),
    question: v.optional(
      v.object({ text: v.string(), by: v.id('people'), at: v.number(), answer: v.optional(v.string()) }),
    ),
    agentToldAt: v.optional(v.number()),
    awaitedAt: v.optional(v.number()),
    escalated: v.boolean(),
    reminders: v.optional(v.number()),
    remindedAt: v.optional(v.number()),
  })
    .index('by_person', ['personId', 'toolId'])
    .index('by_decision', ['personId', 'status', 'decidedAt'])
    .index('by_tool_decision', ['toolId', 'decidedAt'])
    .index('by_time_decided', ['decidedAt'])
    .index('by_decided_for', ['decidedFor', 'decidedAt'])
    .index('by_tool', ['toolId', 'status'])
    .index('by_status', ['status', 'escalated'])
    .index('by_reminder', ['status', 'remindedAt']),

  agentKeys: defineTable({
    personId: v.id('people'),
    name: v.string(),
    hash: v.string(),
    lastUsedAt: v.optional(v.number()),
    revoked: v.boolean(),
  })
    .index('by_hash', ['hash'])
    .index('by_person', ['personId', 'revoked']),

  agentSettings: defineTable({
    personId: v.id('people'),
    toolId: v.id('tools'),
    key: v.string(),
    choice: agentChoice,
    agent: v.optional(v.string()),
  })
    .index('by_person', ['personId', 'toolId', 'key'])
    .index('by_action', ['toolId', 'key', 'choice']),

  calls: defineTable({
    personId: v.id('people'),
    toolId: v.id('tools'),
    actionId: v.optional(v.id('actions')),
    toolName: v.string(),
    actionTitle: v.string(),
    agent: v.string(),
    agentVerified: v.boolean(),
    door,
    account: v.union(v.literal('personal'), v.literal('shared'), v.literal('none')),
    inputs: v.optional(v.string()),
    label: v.optional(v.string()),
    confirmedAt: v.optional(v.number()),
    byLimit: v.optional(v.boolean()),
    counted: v.optional(counted),
    status: callStatus,
    problem: v.optional(v.string()),
    keyId: v.optional(v.id('agentKeys')),
    why: v.optional(v.string()),
  })
    .index('by_person', ['personId'])
    .index('by_app', ['agent', 'personId', 'agentVerified', 'keyId'])
    .index('by_tool', ['toolId'])
    .index('by_action', ['actionId', 'door', 'status']),

  checks: defineTable({
    callId: v.id('calls'),
    personId: v.id('people'),
    actionId: v.id('actions'),
    input: v.optional(v.string()),
    result: v.optional(v.string()),
    place: v.optional(v.object({ pastedAt: v.number(), rowId: v.optional(v.id('tableRows')) })),
    status: v.union(
      v.literal('waiting'),
      v.literal('running'),
      v.literal('done'),
      v.literal('failed'),
      v.literal('stopped'),
      v.literal('expired'),
      v.literal('unknown'),
    ),
    expiresAt: v.number(),
    awaitedAt: v.optional(v.number()),
  })
    .index('by_person', ['personId', 'status'])
    .index('by_action', ['actionId', 'status'])
    .index('by_call', ['callId']),

  pushKeys: defineTable({ publicKey: v.string(), privateKey: v.string() }),

  devices: defineTable({
    personId: v.id('people'),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    name: v.string(),
    saysMore: v.boolean(),
    isStopped: v.boolean(),
  })
    .index('by_person', ['personId', 'isStopped'])
    .index('by_endpoint', ['endpoint', 'isStopped']),

  connectors: defineTable({
    name: v.string(),
    keyHash: v.string(),
    keyUntil: v.optional(v.number()),
    revoked: v.boolean(),
    lastSeenAt: v.optional(v.number()),
    offers: v.array(
      v.object({
        slug: v.string(),
        name: v.string(),
        description: v.string(),
        webUrl: v.optional(v.string()),
        actions: v.array(
          v.object({
            name: v.string(),
            title: v.string(),
            description: v.string(),
            level,
            inputSchema: v.string(),
          }),
        ),
      }),
    ),
  }).index('by_key', ['keyHash']),

  jobs: defineTable({
    connectorId: v.id('connectors'),
    callId: v.id('calls'),
    personId: v.id('people'),
    toolId: v.id('tools'),
    actionId: v.id('actions'),
    toolSlug: v.string(),
    action: v.string(),
    input: v.string(),
    status: v.union(v.literal('queued'), v.literal('claimed'), v.literal('answered')),
    result: v.optional(v.string()),
  })
    .index('by_connector', ['connectorId', 'status'])
    .index('by_person', ['personId', 'status'])
    .index('by_call', ['callId']),

  accounts: defineTable({
    personId: v.optional(v.id('people')),
    toolId: v.id('tools'),
    externalId: v.string(),
    status: v.union(v.literal('pending'), v.literal('active')),
  }).index('by_tool', ['toolId', 'personId']),

  tickets: defineTable({
    hash: v.string(),
    personId: v.id('people'),
    toolId: v.id('tools'),
    expiresAt: v.number(),
  }).index('by_hash', ['hash']),

  usage: defineTable({
    toolId: v.id('tools'),
    month: v.string(),
    uses: v.number(),
    people: v.number(),
    agents: v.record(v.string(), v.number()),
  }).index('by_month', ['month', 'toolId']),

  usageSeen: defineTable({
    toolId: v.id('tools'),
    month: v.string(),
    personId: v.id('people'),
  }).index('by_month', ['month', 'toolId', 'personId']),

  monthSeen: defineTable({
    month: v.string(),
    personId: v.id('people'),
    did: v.array(deed),
  }).index('by_month', ['month', 'personId']),

  recordViews: defineTable({
    viewerId: v.id('people'),
    personId: v.id('people'),
    reason: v.string(),
    open: v.boolean(),
    searchId: v.optional(v.id('toolSearches')),
    agreedBy: v.optional(v.id('people')),
    status: v.optional(v.union(v.literal('waiting'), v.literal('declined'))),
    openedAt: v.optional(v.number()),
  })
    .index('by_person', ['personId'])
    .index('by_status', ['status'])
    .index('by_search', ['searchId', 'personId']),

  toolSearches: defineTable({
    viewerId: v.id('people'),
    toolId: v.id('tools'),
    from: v.number(),
    to: v.number(),
    words: v.string(),
    reason: v.string(),
    status: v.union(v.literal('waiting'), v.literal('open'), v.literal('declined'), v.literal('closed')),
    agreedBy: v.optional(v.id('people')),
    openedAt: v.optional(v.number()),
    callIds: v.optional(v.array(v.id('calls'))),
    isCut: v.optional(v.boolean()),
  })
    .index('by_viewer', ['viewerId'])
    .index('by_status', ['status']),

  passes: defineTable({
    personId: v.id('people'),
    toolId: v.id('tools'),
    actionId: v.id('actions'),
    input: v.string(),
    label: v.string(),
    requestId: v.id('requests'),
    openedBy: v.id('people'),
    agent: v.optional(agent),
    usedAt: v.optional(v.number()),
    callId: v.optional(v.id('calls')),
  })
    .index('by_person', ['personId', 'actionId'])
    .index('by_request', ['requestId'])
    .index('by_action', ['actionId', 'usedAt'])
    .index('by_use', ['usedAt']),

  agentsSeen: defineTable({
    personId: v.id('people'),
    agent: v.string(),
    verified: v.boolean(),
    keyId: v.optional(v.id('agentKeys')),
    sid: v.optional(v.string()),
    stoppedAt: v.optional(v.number()),
    since: v.optional(v.number()),
    lastUsedAt: v.number(),
  })
    .index('by_person', ['personId', 'agent'])
    .index('by_last_use', ['lastUsedAt'])
    .index('by_stop', ['stoppedAt', 'lastUsedAt']),

  agentPauses: defineTable({
    personId: v.id('people'),
    app: v.string(),
    agent: v.string(),
    until: v.number(),
  }).index('by_person', ['personId', 'app']),

  wishes: defineTable({
    text: v.string(),
    personId: v.id('people'),
    supporters: v.array(v.id('people')),
    status: v.union(v.literal('waiting'), v.literal('added'), v.literal('declined')),
    note: v.optional(v.string()),
    toolId: v.optional(v.id('tools')),
    answeredBy: v.optional(v.id('people')),
    answeredAt: v.optional(v.number()),
    seenBy: v.optional(v.array(v.id('people'))),
  })
    .index('by_status', ['status'])
    .index('by_answer', ['answeredAt']),

  counts: defineTable({
    month: v.string(),
    key: v.string(),
    count: v.number(),
  }).index('by_month', ['month', 'key']),

  events: defineTable({
    kind: eventKind,
    actorId: v.optional(v.id('people')),
    personId: v.optional(v.id('people')),
    formerId: v.optional(v.id('people')),
    toolId: v.optional(v.id('tools')),
    groupId: v.optional(v.id('groups')),
    detail: v.string(),
  })
    .index('by_tool', ['toolId'])
    .index('by_person', ['personId'])
    .index('by_former', ['formerId'])
    .index('by_actor', ['actorId'])
    .index('by_kind', ['kind']),

  tables: defineTable({
    toolId: v.id('tools'),
    columns: v.array(v.string()),
    naming: v.number(),
    changes: v.number(),
    pastedAt: v.number(),
    pastedBy: v.id('people'),
  }).index('by_tool', ['toolId']),

  tableRows: defineTable({
    toolId: v.id('tools'),
    position: v.number(),
    cells: v.array(v.string()),
  }).index('by_tool', ['toolId', 'position']),

  sampleRecords: defineTable({
    slug: v.string(),
    title: v.string(),
    detail: v.string(),
  }).index('by_slug', ['slug']),
});
