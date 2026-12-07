import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { demoEvents } from '../public/demo.mjs';
import { makeServer } from '../server.mjs';

test('API и страницы изолируют демо, архивные статусы и непроверенные записи', async () => {
  const now = new Date('2026-12-07T04:00:00Z');
  const [example, second, , , , , postponed, cancelled] = demoEvents(now);
  const event = {
    ...example, id: 'official-test', slug: 'official-test',
    sourceUrl: 'https://example.org/source', registrationUrl: 'https://example.org/signup',
  };
  const pending = { ...second, reviewStatus: /** @type {const} */ ('pending') };
  let outage = false;
  const server = makeServer({
    clock: () => now,
    load: async () => {
      if (outage) throw new Error('Временная ошибка чтения в тесте');
      return [event, pending, postponed, cancelled];
    },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const origin = `http://127.0.0.1:${address.port}`;
    const current = await (await fetch(`${origin}/api/events`)).json();
    assert.deepEqual(current.events.map(/** @param {{ slug: string }} item */ (item) => item.slug), ['official-test']);
    assert.equal((await fetch(`${origin}/events/${pending.slug}`)).status, 404);
    assert.equal((await fetch(`${origin}/api/events/${pending.slug}`)).status, 404);
    assert.equal((await fetch(`${origin}/events/unknown`)).status, 404);
    assert.equal((await fetch(`${origin}/assets/unknown`)).status, 404);

    const demo = await (await fetch(`${origin}/api/demo/events`)).json();
    assert.ok(demo.events.length > 0);
    assert.ok(demo.events.every(/** @param {{ id: string }} item */ (item) => item.id.startsWith('demo-')));
    assert.equal((await fetch(`${origin}/events/${example.slug}`)).status, 404);
    assert.equal((await fetch(`${origin}/demo/events/${event.slug}`)).status, 404);
    assert.equal((await fetch(`${origin}/demo/registration/${example.slug}`)).status, 200);
    assert.equal((await fetch(`${origin}/registration/${event.slug}`)).status, 404);

    const official = await (await fetch(`${origin}/api/events/official-test`)).json();
    assert.equal(official.event.registrationUrl, 'https://example.org/signup');
    const saved = await (await fetch(`${origin}/api/favorites?slug=${postponed.slug}&slug=${cancelled.slug}&slug=${pending.slug}`)).json();
    assert.deepEqual(saved.events.map(/** @param {{ eventStatus: string }} item */ (item) => item.eventStatus), ['postponed', 'cancelled']);
    assert.equal((await fetch(`${origin}/api/events/${cancelled.slug}/calendar.ics`)).status, 404);
    const calendar = await fetch(`${origin}/api/events/${event.slug}/calendar.ics`);
    assert.match(calendar.headers.get('content-type') ?? '', /text\/calendar/);
    assert.match(await calendar.text(), /DTSTART:20261208T040000Z/);

    outage = true;
    assert.equal((await fetch(`${origin}/api/events`)).status, 503);
    outage = false;
    assert.equal((await fetch(`${origin}/api/events`)).status, 200);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
