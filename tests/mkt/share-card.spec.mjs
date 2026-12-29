// SHARE-1 — what a story's page tells a site that unfurls its link: its own picture when the covers job has
// stored one, and exactly what it said before when it hasn't. Read from the page's own HTML.
import { test, expect } from '@playwright/test';
import { reset, PICTURE, SLUG, TITLE } from './harness.mjs';

const tags = async (request, slug) => {
  const html = await (await request.get(`/stories/${slug}`)).text(), out = {};
  for (const [tag] of html.matchAll(/<meta [^>]*>/g)) {
    const name = tag.match(/(?:property|name)="((?:og|twitter):(?:image|card)[^"]*)"/)?.[1];
    if (name) (out[name] ||= []).push(tag.match(/content="([^"]*)"/)[1].replace(/&amp;/g, '&'));
  }
  return out;
};
// What a story without a picture said before SHARE-1, and still says.
const asBefore = (slug) => {
  const image = `https://og.calvaryscribblings.co.uk/?slug=${slug}`;
  return { 'og:image': [image], 'og:image:alt': [TITLE], 'twitter:card': ['summary_large_image'], 'twitter:image': [image] };
};

test('with a picture, one image: ours, its size, its type and its words', async ({ request }) => {
  await reset();
  const alt = `${TITLE} by Ada Fixture`;
  expect(await tags(request, `${SLUG}-pictured`)).toEqual({
    'og:image': [PICTURE], 'og:image:width': ['1200'], 'og:image:height': ['630'], 'og:image:type': ['image/jpeg'], 'og:image:alt': [alt],
    'twitter:card': ['summary_large_image'], 'twitter:image': [PICTURE], 'twitter:image:alt': [alt],
  });
});
test('without one, or with an address that isn’t our store’s: what the page said before', async ({ request }) => {
  await reset();
  for (const slug of [SLUG, `${SLUG}-elsewhere`]) expect(await tags(request, slug), slug).toEqual(asBefore(slug));
});
