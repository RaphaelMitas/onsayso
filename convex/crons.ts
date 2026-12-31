import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();

crons.interval('mirror the company directory', { minutes: 10 }, internal.directory.sync);
crons.hourly('remind about waiting requests', { minuteUTC: 17 }, internal.notify.escalate, {});
crons.hourly('clean up', { minuteUTC: 43 }, internal.cleanup.daily);
crons.interval('put the public demo back to its start', { minutes: 15 }, internal.demo.tidyUp);

crons.interval('notice connectors that went offline', { minutes: 2 }, internal.connectors.noticeOffline);

export default crons;
