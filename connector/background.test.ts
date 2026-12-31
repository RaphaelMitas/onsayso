import { expect, test } from 'vitest';
import { plistFor, unitFor } from './background';

const program = {
  words: ['/usr/bin/node', '/home/a & b/50% "off"/onsayso.mjs'],
  folder: '/home/a & b/50% "off"',
  env: { PATH: '/usr/bin:/home/$me/bin' },
};

test('folders with special signs end up whole in both files', () => {
  const plist = plistFor('onsayso.connector.1', program);
  expect(plist).toContain('<string>/home/a &amp; b/50% "off"/onsayso.mjs</string>');
  const unit = unitFor(program);
  expect(unit).toContain('ExecStart="/usr/bin/node" "/home/a & b/50%% \\"off\\"/onsayso.mjs"');
  expect(unit).toContain('Environment="PATH=/usr/bin:/home/$me/bin"');
});

test('both start again after a crash, but not after a connector ended on purpose', () => {
  expect(plistFor('x', program)).toContain('<key>SuccessfulExit</key><false/>');
  expect(unitFor(program)).toContain('Restart=on-failure');
});
