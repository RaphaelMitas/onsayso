import { expect, test } from 'vitest';
import { api } from '@/convex/_generated/api';
import { newCompany } from './company';

async function companyWithWish() {
  const company = await newCompany();
  const wishId = await company.as('mira').mutation(api.wishes.make, { text: ' A map of all docks ' });
  const seenBy = async (key: string) => {
    const { waiting, answered } = await company.as(key).query(api.wishes.list, {});
    return [...waiting, ...answered].find(({ id }) => id === wishId);
  };
  return { ...company, wishId, seenBy };
}

test('others can join a wish without seeing who made it, admins see names', async () => {
  const { as, wishId, seenBy } = await companyWithWish();
  await as('lena').mutation(api.wishes.join, { wishId });
  await as('lena').mutation(api.wishes.join, { wishId });
  expect(await seenBy('noor')).toMatchObject({ text: 'A map of all docks', people: 2, names: null, isMine: false });
  expect(await seenBy('lena')).toMatchObject({ isMine: true });
  expect((await seenBy('jonas'))?.names).toEqual(['Mira Adler', 'Lena Okafor']);
});

test('the answer reaches everyone who asked, and nobody else', async () => {
  const { as, wishId, seenBy, toolId } = await companyWithWish();
  await as('lena').mutation(api.wishes.join, { wishId });
  const added = { wishId, answer: { type: 'added' as const, toolId: await toolId('dock') } };
  await expect(as('lena').mutation(api.wishes.decide, added)).rejects.toThrow('Only admins');
  await as('jonas').mutation(api.wishes.decide, added);
  expect(await seenBy('lena')).toMatchObject({ status: 'added', tool: { slug: 'dock' }, answeredBy: 'Jonas Weil' });
  expect(await seenBy('noor')).toBeUndefined();
  await expect(as('jonas').mutation(api.wishes.decide, added)).rejects.toThrow('already answered');
});

test('the answer is news on every page until each person has seen it', async () => {
  const { as, wishId } = await companyWithWish();
  const news = async (key: string) => await as(key).query(api.wishes.news, {});
  await as('lena').mutation(api.wishes.join, { wishId });
  await as('jonas').mutation(api.wishes.join, { wishId });
  expect(await news('mira')).toEqual([]);
  const answer = { type: 'declined' as const, note: 'The dock console shows this.' };
  await as('jonas').mutation(api.wishes.decide, { wishId, answer });
  const told = [{ id: wishId, tool: null, note: 'The dock console shows this.', answeredBy: 'Jonas Weil' }];
  expect(await news('mira')).toMatchObject(told);
  expect(await news('noor')).toEqual([]);
  expect(await news('jonas')).toEqual([]);
  await as('noor').mutation(api.wishes.seen, { wishId });
  await as('mira').mutation(api.wishes.seen, { wishId });
  expect(await news('mira')).toEqual([]);
  expect(await news('lena')).toMatchObject(told);
});

test('a no needs a reason', async () => {
  const { as, wishId, seenBy } = await companyWithWish();
  const decline = async (note: string) =>
    await as('jonas').mutation(api.wishes.decide, { wishId, answer: { type: 'declined', note } });
  await expect(decline(' ')).rejects.toThrow('Say why not');
  await decline('The dock console shows this.');
  expect(await seenBy('mira')).toMatchObject({ status: 'declined', note: 'The dock console shows this.' });
});

test('taking a wish back leaves it for the others, and removes it when nobody is left', async () => {
  const { as, wishId, seenBy } = await companyWithWish();
  await as('lena').mutation(api.wishes.join, { wishId });
  await as('mira').mutation(api.wishes.takeBack, { wishId });
  expect((await seenBy('jonas'))?.names).toEqual(['Lena Okafor']);
  await as('lena').mutation(api.wishes.takeBack, { wishId });
  expect(await seenBy('jonas')).toBeUndefined();
});

test('one person can’t fill the list', async () => {
  const { as } = await newCompany();
  const wish = async (text: string) => await as('noor').mutation(api.wishes.make, { text });
  for (const text of ['1', '2', '3', '4', '5']) await wish(text);
  await expect(wish('6')).rejects.toThrow('Take one back first');
});
