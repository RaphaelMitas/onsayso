/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as access from "../access.js";
import type * as activity from "../activity.js";
import type * as admins from "../admins.js";
import type * as agentKeys from "../agentKeys.js";
import type * as agentSettings from "../agentSettings.js";
import type * as agreements from "../agreements.js";
import type * as calls from "../calls.js";
import type * as changes from "../changes.js";
import type * as checks from "../checks.js";
import type * as cleanup from "../cleanup.js";
import type * as cloud from "../cloud.js";
import type * as composio from "../composio.js";
import type * as connection from "../connection.js";
import type * as connectors from "../connectors.js";
import type * as counting from "../counting.js";
import type * as crons from "../crons.js";
import type * as demo from "../demo.js";
import type * as demoAgent from "../demoAgent.js";
import type * as devices from "../devices.js";
import type * as directory from "../directory.js";
import type * as find from "../find.js";
import type * as grants from "../grants.js";
import type * as groups from "../groups.js";
import type * as http from "../http.js";
import type * as jobs from "../jobs.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_actionAdvice from "../lib/actionAdvice.js";
import type * as lib_agentChoice from "../lib/agentChoice.js";
import type * as lib_agentName from "../lib/agentName.js";
import type * as lib_batches from "../lib/batches.js";
import type * as lib_becomeChange from "../lib/becomeChange.js";
import type * as lib_changeWords from "../lib/changeWords.js";
import type * as lib_cloudAccount from "../lib/cloudAccount.js";
import type * as lib_composioApi from "../lib/composioApi.js";
import type * as lib_connectedApps from "../lib/connectedApps.js";
import type * as lib_counts from "../lib/counts.js";
import type * as lib_demoCompany from "../lib/demoCompany.js";
import type * as lib_demoNumbers from "../lib/demoNumbers.js";
import type * as lib_describe from "../lib/describe.js";
import type * as lib_email from "../lib/email.js";
import type * as lib_gateway from "../lib/gateway.js";
import type * as lib_guardian from "../lib/guardian.js";
import type * as lib_input from "../lib/input.js";
import type * as lib_jobTimes from "../lib/jobTimes.js";
import type * as lib_limitRule from "../lib/limitRule.js";
import type * as lib_limits from "../lib/limits.js";
import type * as lib_links from "../lib/links.js";
import type * as lib_mask from "../lib/mask.js";
import type * as lib_matching from "../lib/matching.js";
import type * as lib_membership from "../lib/membership.js";
import type * as lib_months from "../lib/months.js";
import type * as lib_newComputer from "../lib/newComputer.js";
import type * as lib_nextStep from "../lib/nextStep.js";
import type * as lib_numbered from "../lib/numbered.js";
import type * as lib_offeredSchema from "../lib/offeredSchema.js";
import type * as lib_openAccess from "../lib/openAccess.js";
import type * as lib_outcome from "../lib/outcome.js";
import type * as lib_outside from "../lib/outside.js";
import type * as lib_oversight from "../lib/oversight.js";
import type * as lib_ownWords from "../lib/ownWords.js";
import type * as lib_ownerLimit from "../lib/ownerLimit.js";
import type * as lib_passes from "../lib/passes.js";
import type * as lib_pause from "../lib/pause.js";
import type * as lib_people from "../lib/people.js";
import type * as lib_pilot from "../lib/pilot.js";
import type * as lib_present from "../lib/present.js";
import type * as lib_publicDemo from "../lib/publicDemo.js";
import type * as lib_receipt from "../lib/receipt.js";
import type * as lib_refuse from "../lib/refuse.js";
import type * as lib_requestFacts from "../lib/requestFacts.js";
import type * as lib_requestNews from "../lib/requestNews.js";
import type * as lib_ring from "../lib/ring.js";
import type * as lib_scriptedAgent from "../lib/scriptedAgent.js";
import type * as lib_secrets from "../lib/secrets.js";
import type * as lib_settings from "../lib/settings.js";
import type * as lib_successors from "../lib/successors.js";
import type * as lib_table from "../lib/table.js";
import type * as lib_tableWords from "../lib/tableWords.js";
import type * as lib_tableWork from "../lib/tableWork.js";
import type * as lib_tell from "../lib/tell.js";
import type * as lib_toolNames from "../lib/toolNames.js";
import type * as lib_topics from "../lib/topics.js";
import type * as lib_usage from "../lib/usage.js";
import type * as lib_viewer from "../lib/viewer.js";
import type * as lib_waitForAnswer from "../lib/waitForAnswer.js";
import type * as lib_webPush from "../lib/webPush.js";
import type * as lib_whileAway from "../lib/whileAway.js";
import type * as lib_why from "../lib/why.js";
import type * as lib_workosApps from "../lib/workosApps.js";
import type * as lib_workosDirectory from "../lib/workosDirectory.js";
import type * as loops from "../loops.js";
import type * as mcp from "../mcp.js";
import type * as mcpAuth from "../mcpAuth.js";
import type * as mcpData from "../mcpData.js";
import type * as notify from "../notify.js";
import type * as overview from "../overview.js";
import type * as passes from "../passes.js";
import type * as pastUses from "../pastUses.js";
import type * as people from "../people.js";
import type * as pilots from "../pilots.js";
import type * as report from "../report.js";
import type * as requests from "../requests.js";
import type * as samples from "../samples.js";
import type * as searches from "../searches.js";
import type * as session from "../session.js";
import type * as settings from "../settings.js";
import type * as standIns from "../standIns.js";
import type * as tables from "../tables.js";
import type * as tickets from "../tickets.js";
import type * as toolApi from "../toolApi.js";
import type * as tools from "../tools.js";
import type * as usage from "../usage.js";
import type * as wishes from "../wishes.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  access: typeof access;
  activity: typeof activity;
  admins: typeof admins;
  agentKeys: typeof agentKeys;
  agentSettings: typeof agentSettings;
  agreements: typeof agreements;
  calls: typeof calls;
  changes: typeof changes;
  checks: typeof checks;
  cleanup: typeof cleanup;
  cloud: typeof cloud;
  composio: typeof composio;
  connection: typeof connection;
  connectors: typeof connectors;
  counting: typeof counting;
  crons: typeof crons;
  demo: typeof demo;
  demoAgent: typeof demoAgent;
  devices: typeof devices;
  directory: typeof directory;
  find: typeof find;
  grants: typeof grants;
  groups: typeof groups;
  http: typeof http;
  jobs: typeof jobs;
  "lib/access": typeof lib_access;
  "lib/actionAdvice": typeof lib_actionAdvice;
  "lib/agentChoice": typeof lib_agentChoice;
  "lib/agentName": typeof lib_agentName;
  "lib/batches": typeof lib_batches;
  "lib/becomeChange": typeof lib_becomeChange;
  "lib/changeWords": typeof lib_changeWords;
  "lib/cloudAccount": typeof lib_cloudAccount;
  "lib/composioApi": typeof lib_composioApi;
  "lib/connectedApps": typeof lib_connectedApps;
  "lib/counts": typeof lib_counts;
  "lib/demoCompany": typeof lib_demoCompany;
  "lib/demoNumbers": typeof lib_demoNumbers;
  "lib/describe": typeof lib_describe;
  "lib/email": typeof lib_email;
  "lib/gateway": typeof lib_gateway;
  "lib/guardian": typeof lib_guardian;
  "lib/input": typeof lib_input;
  "lib/jobTimes": typeof lib_jobTimes;
  "lib/limitRule": typeof lib_limitRule;
  "lib/limits": typeof lib_limits;
  "lib/links": typeof lib_links;
  "lib/mask": typeof lib_mask;
  "lib/matching": typeof lib_matching;
  "lib/membership": typeof lib_membership;
  "lib/months": typeof lib_months;
  "lib/newComputer": typeof lib_newComputer;
  "lib/nextStep": typeof lib_nextStep;
  "lib/numbered": typeof lib_numbered;
  "lib/offeredSchema": typeof lib_offeredSchema;
  "lib/openAccess": typeof lib_openAccess;
  "lib/outcome": typeof lib_outcome;
  "lib/outside": typeof lib_outside;
  "lib/oversight": typeof lib_oversight;
  "lib/ownWords": typeof lib_ownWords;
  "lib/ownerLimit": typeof lib_ownerLimit;
  "lib/passes": typeof lib_passes;
  "lib/pause": typeof lib_pause;
  "lib/people": typeof lib_people;
  "lib/pilot": typeof lib_pilot;
  "lib/present": typeof lib_present;
  "lib/publicDemo": typeof lib_publicDemo;
  "lib/receipt": typeof lib_receipt;
  "lib/refuse": typeof lib_refuse;
  "lib/requestFacts": typeof lib_requestFacts;
  "lib/requestNews": typeof lib_requestNews;
  "lib/ring": typeof lib_ring;
  "lib/scriptedAgent": typeof lib_scriptedAgent;
  "lib/secrets": typeof lib_secrets;
  "lib/settings": typeof lib_settings;
  "lib/successors": typeof lib_successors;
  "lib/table": typeof lib_table;
  "lib/tableWords": typeof lib_tableWords;
  "lib/tableWork": typeof lib_tableWork;
  "lib/tell": typeof lib_tell;
  "lib/toolNames": typeof lib_toolNames;
  "lib/topics": typeof lib_topics;
  "lib/usage": typeof lib_usage;
  "lib/viewer": typeof lib_viewer;
  "lib/waitForAnswer": typeof lib_waitForAnswer;
  "lib/webPush": typeof lib_webPush;
  "lib/whileAway": typeof lib_whileAway;
  "lib/why": typeof lib_why;
  "lib/workosApps": typeof lib_workosApps;
  "lib/workosDirectory": typeof lib_workosDirectory;
  loops: typeof loops;
  mcp: typeof mcp;
  mcpAuth: typeof mcpAuth;
  mcpData: typeof mcpData;
  notify: typeof notify;
  overview: typeof overview;
  passes: typeof passes;
  pastUses: typeof pastUses;
  people: typeof people;
  pilots: typeof pilots;
  report: typeof report;
  requests: typeof requests;
  samples: typeof samples;
  searches: typeof searches;
  session: typeof session;
  settings: typeof settings;
  standIns: typeof standIns;
  tables: typeof tables;
  tickets: typeof tickets;
  toolApi: typeof toolApi;
  tools: typeof tools;
  usage: typeof usage;
  wishes: typeof wishes;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
