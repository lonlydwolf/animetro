// Explore's Clear filters, pressed as a rider presses it. tests/explore-paging.test.mjs has the results' races, on a
// stand-in page that can't show what a real form does with its controls' names.
import { test, expect, settled } from './fixtures.mjs';

const shown = page => page.locator('#results a[href*="id="]').evaluateAll(as => as.slice(0, 20).map(a => new URL(a.href).searchParams.get('id')));
// all that says which filters are on: the controls, the tags below them, the page's address and the words that follow them
const state = page => page.evaluate(() => {
  const form = document.querySelector('#filters'), text = s => document.querySelector(s).textContent;
  return {
    controls: [...new FormData(form)], tagInput: form.querySelector('#tag-input').value, tags: [...form.querySelectorAll('[data-tag]')].map(t => t.dataset.tag),
    address: location.search, score: text('#score-val'), ticket: text('#ticket-note'), toggle: text('#toggle'),
  };
});
const loaded = async page => { await settled(page); await expect.poll(async () => (await shown(page)).length).toBeGreaterThan(0); };

/** Explore as it opens with nothing chosen: its filters and first results, which Clear filters has to bring back. */
async function untouched(page) {
  await page.goto('/explore.html');
  await loaded(page);
  const fresh = { state: await state(page), shown: await shown(page) };
  expect(fresh.state).toMatchObject({ tags: [], score: 'any', toggle: 'Filters' });
  return fresh;
}
async function clears(page, fresh) {
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect.poll(() => state(page)).toEqual(fresh.state);
  await expect.poll(() => shown(page)).toEqual(fresh.shown);
}

test('Clear filters puts every filter back and reloads the results', async ({ signIn }) => {
  const page = await signIn('rider'), filters = page.locator('#filters');
  const fresh = await untouched(page);
  await filters.getByText('Adventure', { exact: true }).click();
  await filters.getByText('Teen', { exact: true }).click();
  await filters.getByText('New to me').click();
  await filters.getByLabel('Tags').fill('Trains');
  await filters.getByLabel('Tags').press('Tab'); // leaving the field adds the tag
  await filters.getByLabel('Format').selectOption('TV');
  await filters.getByLabel('Status').selectOption('FINISHED');
  await filters.getByLabel('Season').selectOption('SPRING');
  await filters.getByLabel('Sort by').selectOption('SCORE_DESC');
  await filters.getByLabel('Title').fill('lantern');
  await filters.getByLabel('Year').fill('2019');
  await filters.getByLabel('Minimum score').fill('50');
  await expect(page.locator('#toggle')).toHaveText('Filters (10)');
  await expect.poll(() => shown(page)).not.toEqual(fresh.shown);
  await clears(page, fresh);
});

// A link's filters are on from the start, and "back to how the page began" would keep them
test('Clear filters also clears what a link chose', async ({ signIn }) => {
  const page = await signIn('guest');
  const fresh = await untouched(page);
  await page.goto('/explore.html?genres=Adventure,Fantasy&tags=Trains&ticket=teen&format=TV&score=50&q=lantern');
  await loaded(page);
  await expect(page.locator('#toggle')).toHaveText('Filters (6)');
  expect(await shown(page)).not.toEqual(fresh.shown);
  await clears(page, fresh);
});
