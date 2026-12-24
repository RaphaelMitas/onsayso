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
import type * as agentKeys from "../agentKeys.js";
import type * as agentSettings from "../agentSettings.js";
import type * as calls from "../calls.js";
import type * as checks from "../checks.js";
import type * as cleanup from "../cleanup.js";
import type * as cloud from "../cloud.js";
import type * as composio from "../composio.js";
import type * as connection from "../connection.js";
import type * as connectors from "../connectors.js";
import type * as demo from "../demo.js";
import type * as directory from "../directory.js";
import type * as grants from "../grants.js";
import type * as groups from "../groups.js";
import type * as http from "../http.js";
import type * as jobs from "../jobs.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_demoCompany from "../lib/demoCompany.js";
import type * as lib_describe from "../lib/describe.js";
import type * as lib_gateway from "../lib/gateway.js";
import type * as lib_input from "../lib/input.js";
import type * as lib_limits from "../lib/limits.js";
import type * as lib_links from "../lib/links.js";
import type * as lib_mask from "../lib/mask.js";
import type * as lib_outcome from "../lib/outcome.js";
import type * as lib_present from "../lib/present.js";
import type * as lib_refuse from "../lib/refuse.js";
import type * as lib_secrets from "../lib/secrets.js";
import type * as lib_settings from "../lib/settings.js";
import type * as lib_toolNames from "../lib/toolNames.js";
import type * as lib_usage from "../lib/usage.js";
import type * as lib_viewer from "../lib/viewer.js";
import type * as mcp from "../mcp.js";
import type * as mcpAuth from "../mcpAuth.js";
import type * as mcpData from "../mcpData.js";
import type * as notify from "../notify.js";
import type * as people from "../people.js";
import type * as requests from "../requests.js";
import type * as samples from "../samples.js";
import type * as session from "../session.js";
import type * as settings from "../settings.js";
import type * as tickets from "../tickets.js";
import type * as toolApi from "../toolApi.js";
import type * as tools from "../tools.js";
import type * as usage from "../usage.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  access: typeof access;
  activity: typeof activity;
  agentKeys: typeof agentKeys;
  agentSettings: typeof agentSettings;
  calls: typeof calls;
  checks: typeof checks;
  cleanup: typeof cleanup;
  cloud: typeof cloud;
  composio: typeof composio;
  connection: typeof connection;
  connectors: typeof connectors;
  demo: typeof demo;
  directory: typeof directory;
  grants: typeof grants;
  groups: typeof groups;
  http: typeof http;
  jobs: typeof jobs;
  "lib/access": typeof lib_access;
  "lib/demoCompany": typeof lib_demoCompany;
  "lib/describe": typeof lib_describe;
  "lib/gateway": typeof lib_gateway;
  "lib/input": typeof lib_input;
  "lib/limits": typeof lib_limits;
  "lib/links": typeof lib_links;
  "lib/mask": typeof lib_mask;
  "lib/outcome": typeof lib_outcome;
  "lib/present": typeof lib_present;
  "lib/refuse": typeof lib_refuse;
  "lib/secrets": typeof lib_secrets;
  "lib/settings": typeof lib_settings;
  "lib/toolNames": typeof lib_toolNames;
  "lib/usage": typeof lib_usage;
  "lib/viewer": typeof lib_viewer;
  mcp: typeof mcp;
  mcpAuth: typeof mcpAuth;
  mcpData: typeof mcpData;
  notify: typeof notify;
  people: typeof people;
  requests: typeof requests;
  samples: typeof samples;
  session: typeof session;
  settings: typeof settings;
  tickets: typeof tickets;
  toolApi: typeof toolApi;
  tools: typeof tools;
  usage: typeof usage;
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
