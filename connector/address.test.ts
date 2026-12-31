import { describe, expect, test } from 'vitest';
import { lookUpAt, readAddress, shownWith } from './address';
import { offersOf, readConfig } from './config';
import { requestFor } from './send';

const about = { name: 'look', title: 'Look', headersFromEnv: {} };
const toolWith = (action: object) => ({ tools: [{ slug: 'a', name: 'A', description: '', actions: [action] }] });

function share(line: string, values: string[], words = values) {
  const address = readAddress(line);
  const changing = values.map((value, index) => {
    const parts = address.parts.filter((part) => part.value === value);
    return { part: parts[values.slice(0, index).filter((each) => each === value).length], words: words[index] };
  });
  return lookUpAt(address, changing, about);
}

describe('an address from the browser', () => {
  test('is asked for again exactly as it was, with the marked part filled in', () => {
    const action = share('http://phones.local/find/people?name=front+desk&floor=2', ['front desk'], ['Who?']);
    expect(action).toMatchObject({ method: 'GET', level: 'look', example: { who: 'front desk' } });
    const [tool] = readConfig(toolWith(action)).tools;
    const sent = requestFor(tool.actions[0], { input: { who: 'Mira & Co' }, person: 'mira', env: {} });
    expect(sent.url).toBe('http://phones.local/find/people?name=Mira%20%26%20Co&floor=2');
  });

  test('two parts with one name, or one query field twice, stay two', () => {
    expect(share('http://a.local/docks/14/docks/15', ['14', '15'], ['dock', 'dock']).url).toBe(
      'http://a.local/docks/{dock}/docks/{dock2}',
    );
    const twice = share('http://a.local/t?status=open&status=late', ['open', 'late'], ['status', 'status']);
    expect(twice.url).toBe('http://a.local/t?status={status}&status={status2}');
    expect(twice.example).toEqual({ status: 'open', status2: 'late' });
  });

  test('braces in it never become a field, so the file can always be read again', () => {
    for (const line of ['http://a.local/x?filter={open}', 'http://a.local/{id}/x?token={token}&q={q}']) {
      const { url } = share(line, []);
      expect(url).not.toMatch(/[{}]/);
      expect(() => readConfig(toolWith(share(line, [])))).not.toThrow();
    }
  });

  test.each(['touch x', 'wiki.local', 'http://{host}/x', 'curl http://a.local', 'file:///etc/passwd'])(
    '%s is refused',
    (line) => {
      expect(() => readAddress(line)).toThrow('not a full address');
    },
  );

  test('a password in it is refused, and a key in it is not shown, not offered and not sent to the app', () => {
    expect(() => readAddress('http://me:pw@a.local/')).toThrow('Leave the user name and password out');
    const address = readAddress('http://a.local/x?api_key=abc123&q=bell');
    expect(address.parts.filter(({ canChange }) => canChange).map(({ name }) => name)).toEqual(['word', 'q']);
    expect(shownWith(address)).toBe('http://a.local/x?api_key=…&q=bell');
    expect(JSON.stringify(offersOf(toolWith(lookUpAt(address, [], about))))).not.toMatch(/abc123|a\.local/);
  });
});
