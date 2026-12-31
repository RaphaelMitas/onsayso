import { expect, test } from 'vitest';
import { plistFor } from './background';

const program = {
  words: ['/usr/bin/node', '/home/a & b/50% "off"/onsayso.mjs'],
  folder: '/home/a & b/50% "off"',
  env: { PATH: '/usr/bin:/home/$me/bin' },
};

test('folders with special signs end up whole in the file', () => {
  const plist = plistFor('onsayso.connector.1', program);
  expect(plist).toContain('<string>/home/a &amp; b/50% "off"/onsayso.mjs</string>');
});

test('it starts again after a crash, but not after a connector ended on purpose', () => {
  expect(plistFor('x', program)).toContain('<key>SuccessfulExit</key><false/>');
});
