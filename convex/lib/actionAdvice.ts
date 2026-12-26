export type Risk = 'destroys' | 'unlimited';

const everyday: Record<string, string[]> = {
  linear: [
    'SEARCH_ISSUES',
    'GET_LINEAR_ISSUE',
    'LIST_LINEAR_TEAMS',
    'CREATE_LINEAR_ISSUE',
    'CREATE_LINEAR_COMMENT',
    'UPDATE_ISSUE',
  ],
  jira: ['SEARCH_ISSUES', 'GET_ISSUE', 'GET_ALL_PROJECTS', 'CREATE_ISSUE', 'ADD_COMMENT', 'TRANSITION_ISSUE'],
  github: [
    'SEARCH_ISSUES_AND_PULL_REQUESTS',
    'GET_AN_ISSUE',
    'GET_A_PULL_REQUEST',
    'CREATE_AN_ISSUE',
    'CREATE_AN_ISSUE_COMMENT',
  ],
  notion: ['SEARCH_NOTION_PAGE', 'GET_PAGE_MARKDOWN', 'QUERY_DATABASE', 'CREATE_NOTION_PAGE', 'CREATE_COMMENT'],
  slack: ['SEARCH_MESSAGES', 'FIND_CHANNELS', 'FETCH_CONVERSATION_HISTORY', 'SEND_MESSAGE'],
  gmail: ['FETCH_EMAILS', 'FETCH_MESSAGE_BY_THREAD_ID', 'CREATE_EMAIL_DRAFT'],
  googlecalendar: ['FIND_EVENT', 'FIND_FREE_SLOTS', 'CREATE_EVENT', 'PATCH_EVENT'],
  googledrive: ['FIND_FILE', 'DOWNLOAD_FILE', 'CREATE_FILE_FROM_TEXT'],
  hubspot: ['SEARCH_CONTACTS_BY_CRITERIA', 'SEARCH_COMPANIES', 'SEARCH_DEALS', 'CREATE_NOTE', 'CREATE_TASK'],
};

const UNLIMITED = /(^|_)(RUN|EXECUTE)_(.*_)?(QUERY|SQL|GRAPHQL|CODE|SCRIPT)(_|$)/;
const DESTROYS = /(^|_)(DELETES?|REMOVE|ARCHIVE|TRASH|PURGE|EMPTY|REVOKE|CANCEL|VOID)(_|$)/;
const BY_FIELD = / by (\w+ )?(ids?|name|property)\b.*$/i;
const PREAMBLE = /^(this (action|tool) (allows (you|users) to )?|tool to )/i;

export function isEveryday(remoteName: string, toolkit: string) {
  return (everyday[toolkit] ?? []).some((name) => remoteName === `${toolkit.toUpperCase()}_${name}`);
}

export function riskOf({ slug, tags }: { slug: string; tags: string[] }): Risk | null {
  if (UNLIMITED.test(slug)) return 'unlimited';
  return tags.includes('destructiveHint') || DESTROYS.test(slug) ? 'destroys' : null;
}

export function summaryOf(description: string) {
  const text = description.trim().replace(/\s+/g, ' ');
  const [sentence] = text.split(/;\s|(?<=\.)(?<!e\.g\.|i\.e\.)\s(?=[A-Z])/);
  const plain = sentence.replace(PREAMBLE, '').replaceAll('`', '');
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

export const askWords = (title: string) => title.replace(BY_FIELD, '');
