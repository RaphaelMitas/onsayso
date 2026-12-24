import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export const level = v.union(v.literal('look'), v.literal('change'));

export const subject = v.union(
  v.object({ type: v.literal('everyone') }),
  v.object({ type: v.literal('group'), id: v.id('groups') }),
  v.object({ type: v.literal('person'), id: v.id('people') }),
);

export const actionCheck = v.union(v.literal('run'), v.literal('ask'), v.literal('always'));

export const agentChoice = v.union(v.literal('run'), v.literal('ask'), v.literal('never'));

export const door = v.union(v.literal('agent'), v.literal('browser'));

export const usageVisibility = v.union(v.literal('admins'), v.literal('owners'), v.literal('everyone'));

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

export const eventKind = v.union(
  v.literal('access.opened'),
  v.literal('access.closed'),
  v.literal('request.made'),
  v.literal('request.approved'),
  v.literal('request.declined'),
  v.literal('request.withdrawn'),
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
  }),

  people: defineTable({
    subject: v.optional(v.string()),
    email: v.string(),
    name: v.string(),
    team: v.optional(v.string()),
    status: v.union(v.literal('active'), v.literal('suspended')),
    isAdmin: v.boolean(),
    directoryUserId: v.optional(v.string()),
    suspendedByDirectory: v.optional(v.boolean()),
  })
    .index('by_subject', ['subject'])
    .index('by_email', ['email'])
    .index('by_directory_user', ['directoryUserId'])
    .index('by_status', ['status'])
    .index('by_admin', ['isAdmin', 'status'])
    .searchIndex('search_name', { searchField: 'name', filterFields: ['status'] }),

  groups: defineTable({
    name: v.string(),
    source: v.union(v.literal('directory'), v.literal('local')),
    status: v.union(v.literal('active'), v.literal('archived')),
    externalId: v.optional(v.string()),
    managerId: v.optional(v.id('people')),
  })
    .index('by_external', ['externalId'])
    .index('by_status', ['status', 'source'])
    .index('by_manager', ['managerId']),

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
    kind: v.union(v.literal('sample'), v.literal('cloud'), v.literal('intranet')),
    status: v.union(v.literal('draft'), v.literal('active'), v.literal('paused')),
    allowGroups: v.boolean(),
    logInputs: v.boolean(),
    browser: v.union(v.literal('linked'), v.literal('own'), v.literal('none')),
    webUrl: v.optional(v.string()),
    keyHash: v.optional(v.string()),
    toolkit: v.optional(v.string()),
    account: v.optional(v.union(v.literal('personal'), v.literal('shared'))),
    connectorId: v.optional(v.id('connectors')),
  })
    .index('by_slug', ['slug'])
    .index('by_owner', ['ownerId'])
    .index('by_status', ['status'])
    .index('by_key', ['keyHash'])
    .index('by_connector', ['connectorId']),

  actions: defineTable({
    toolId: v.id('tools'),
    name: v.string(),
    title: v.string(),
    description: v.string(),
    level,
    check: actionCheck,
    enabled: v.boolean(),
    inputSchema: v.string(),
    remoteName: v.string(),
    confirmLabel: v.optional(v.string()),
  }).index('by_tool', ['toolId', 'name']),

  grants: defineTable({
    toolId: v.id('tools'),
    subject,
    level,
    openedBy: v.id('people'),
    selfApproved: v.optional(v.boolean()),
  })
    .index('by_tool', ['toolId', 'subject'])
    .index('by_subject', ['subject', 'toolId']),

  requests: defineTable({
    personId: v.id('people'),
    toolId: v.id('tools'),
    level,
    reason: v.string(),
    agent: v.optional(v.string()),
    status: v.union(v.literal('waiting'), v.literal('approved'), v.literal('declined'), v.literal('withdrawn')),
    decidedBy: v.optional(v.id('people')),
    decidedAt: v.optional(v.number()),
    note: v.optional(v.string()),
    openedLevel: v.optional(level),
    openedFor: v.optional(subject),
    escalated: v.boolean(),
  })
    .index('by_person', ['personId', 'toolId'])
    .index('by_tool', ['toolId', 'status'])
    .index('by_status', ['status', 'escalated']),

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
  }).index('by_person', ['personId', 'toolId', 'key']),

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
    status: callStatus,
    problem: v.optional(v.string()),
    finishedAt: v.optional(v.number()),
  })
    .index('by_person', ['personId'])
    .index('by_status', ['status']),

  checks: defineTable({
    callId: v.id('calls'),
    personId: v.id('people'),
    actionId: v.id('actions'),
    input: v.optional(v.string()),
    result: v.optional(v.string()),
    status: v.union(
      v.literal('waiting'),
      v.literal('running'),
      v.literal('done'),
      v.literal('failed'),
      v.literal('stopped'),
      v.literal('expired'),
    ),
    expiresAt: v.number(),
  })
    .index('by_person', ['personId', 'status'])
    .index('by_call', ['callId']),

  connectors: defineTable({
    name: v.string(),
    keyHash: v.string(),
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
    status: v.union(
      v.literal('queued'),
      v.literal('claimed'),
      v.literal('done'),
      v.literal('failed'),
      v.literal('expired'),
    ),
    result: v.optional(v.string()),
  })
    .index('by_connector', ['connectorId', 'status'])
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

  recordViews: defineTable({
    viewerId: v.id('people'),
    personId: v.id('people'),
    reason: v.string(),
    open: v.boolean(),
  })
    .index('by_viewer', ['viewerId', 'personId', 'open'])
    .index('by_person', ['personId']),

  events: defineTable({
    kind: eventKind,
    actorId: v.optional(v.id('people')),
    personId: v.optional(v.id('people')),
    toolId: v.optional(v.id('tools')),
    groupId: v.optional(v.id('groups')),
    detail: v.string(),
  })
    .index('by_tool', ['toolId'])
    .index('by_person', ['personId'])
    .index('by_group', ['groupId']),

  sampleRecords: defineTable({
    slug: v.string(),
    title: v.string(),
    detail: v.string(),
  }).index('by_slug', ['slug']),
});
