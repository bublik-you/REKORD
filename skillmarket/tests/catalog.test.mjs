import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { demoEvents } from '../public/demo.mjs';
import { fetchSource, parseCsv, readSources } from '../lib/import.mjs';
import { isPublic, isUpcoming, mergeRows, normalizeEvent, publicationIssues } from '../public/records.mjs';
import { readCatalog, updateCatalog } from '../lib/store.mjs';
import { addMonths, catalogWindow, dateRange, filterEvents, localDay, readFilters, recommendation, registrationState, writeFilters } from '../public/domain.mjs';

/** @typedef {import('../public/domain.mjs').EventRecord} EventRecord */
const now = new Date('2026-12-07T04:00:00Z');
const [workshop, marketing, networking, finance, ai, pitch, postponed, cancelled] = demoEvents(now);
const noInterests = { goals: [], topics: [] };
const plain = readFilters(new URLSearchParams(), noInterests);

test('календарный период меняется в полночь Новосибирска и учитывает длину месяца', () => {
  assert.deepEqual(catalogWindow(new Date('2027-01-31T16:59:59Z')), { start: '2027-01-31', end: '2027-04-30' });
  assert.deepEqual(catalogWindow(new Date('2027-01-31T17:00:00Z')), { start: '2027-02-01', end: '2027-05-01' });
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(localDay('2026-12-07T22:00:00+03:00'), '2026-12-08');
});

test('даты сегодня, завтра, выходные, неделя, месяц и диапазон вычисляются от календарного дня', () => {
  assert.deepEqual(dateRange({ ...plain, date: 'today' }, now), { start: '2026-12-07', end: '2026-12-08' });
  assert.deepEqual(dateRange({ ...plain, date: 'tomorrow' }, now), { start: '2026-12-08', end: '2026-12-09' });
  assert.deepEqual(dateRange({ ...plain, date: 'weekend' }, now), { start: '2026-12-12', end: '2026-12-14' });
  assert.deepEqual(dateRange({ ...plain, date: 'weekend' }, new Date('2026-12-13T04:00:00Z')), { start: '2026-12-13', end: '2026-12-14' });
  assert.deepEqual(dateRange({ ...plain, date: 'week' }, now), { start: '2026-12-07', end: '2026-12-14' });
  assert.deepEqual(dateRange({ ...plain, date: 'month' }, now), { start: '2026-12-07', end: '2027-01-07' });
  assert.deepEqual(dateRange({ ...plain, date: 'custom', from: '2026-12-08', to: '2026-12-09' }, now), {
    start: '2026-12-08', end: '2026-12-10',
  });
});

test('фильтры работают вместе, имена спикеров ищутся, значения переживают сериализацию URL', () => {
  const speaker = normalizeEvent({ ...marketing, speakers: [{ name: 'Алёна Лескова' }] });
  const filters = readFilters(new URLSearchParams({
    q: 'студия алена', topic: 'marketing', goal: 'learn', date: 'week', format: 'lecture',
    organizer: speaker.organizer ?? '', registration: 'open',
  }), noInterests);
  assert.deepEqual(filterEvents([speaker, workshop, networking, finance, ai, pitch], filters, noInterests, now), [speaker]);
  assert.deepEqual(readFilters(writeFilters(filters), noInterests), filters);
  assert.deepEqual(filterEvents([speaker], { ...filters, date: 'today' }, noInterests, now), []);
  assert.deepEqual(filterEvents([finance], { ...plain, registrationOpen: true }, noInterests, now), []);
  assert.deepEqual(filterEvents([workshop, marketing, ai], {
    ...plain, date: 'custom', from: '2026-12-08', to: '2026-12-09',
  }, noInterests, now), [workshop, marketing]);
  assert.deepEqual(readFilters(new URLSearchParams('goal=__proto__&date=unknown&from=2026-02-31'), noInterests), plain);
});

test('рекомендации ранжируются после фильтров, а нетворкинг не означает встречу с инвестором', () => {
  const interests = /** @type {import('../public/domain.mjs').Interests} */ ({ topics: ['business'], goals: ['learn'] });
  const filters = { ...plain, view: /** @type {const} */ ('personal'), sort: /** @type {const} */ ('recommended') };
  assert.deepEqual(filterEvents([pitch, marketing, networking, workshop], filters, interests, now), [pitch, workshop, marketing, networking]);
  assert.deepEqual(filterEvents([pitch, workshop], { ...filters, date: 'week' }, interests, now), [workshop]);
  assert.deepEqual(filterEvents([ai, marketing], { ...filters, sort: 'soonest' }, interests, now), [marketing, ai]);
  assert.equal(recommendation(networking, { goals: ['investors'], topics: [] }), null);
  assert.equal(recommendation(pitch, { goals: ['investors'], topics: [] }), GOAL_INVESTOR_REASON);
  assert.equal(recommendation(marketing, { goals: [], topics: ['marketing'] }), 'По твоему интересу: маркетинг');
});

const GOAL_INVESTOR_REASON = 'В программе есть встреча с инвесторами';

test('в основной каталог попадают только проверенные открытые очные события за нужный период', () => {
  assert.equal(isUpcoming(workshop, now), true);
  assert.equal(isUpcoming({ ...workshop, attendanceMode: 'hybrid' }, now), true);

  /** @type {Partial<EventRecord>[]} */
  const excluded = [
    { price: 500 }, { price: null }, { reviewStatus: 'pending' }, { reviewStatus: 'rejected' }, { city: 'Бердск' },
    { attendanceMode: 'online' }, { sourceUrl: null }, { verifiedAt: null }, { accessConditions: null },
    { eventStatus: 'cancelled' }, { eventStatus: 'postponed' },
    { startsAt: '2026-12-06T09:00:00Z', endsAt: '2026-12-07T03:59:00Z' },
    { startsAt: '2027-03-06T17:00:00Z', endsAt: '2027-03-06T19:00:00Z' },
  ];
  for (const change of excluded) assert.equal(isUpcoming({ ...workshop, ...change }, now), false, JSON.stringify(change));

  assert.ok(workshop.accessConditions);
  for (const evidence of ['openToPublic', 'noPurchaseOrMembership', 'noEligibilityOrSelection', 'onsiteInCity']) {
    assert.equal(isPublic({ ...workshop, accessConditions: { ...workshop.accessConditions, [evidence]: null } }), false);
  }
  assert.equal(isPublic(postponed), true);
  assert.equal(isUpcoming(cancelled, now), false);
  const restricted = { ...workshop, accessConditions: { ...workshop.accessConditions, openToPublic: false, noEligibilityOrSelection: false, restrictions: 'Для специалистов отрасли' } };
  assert.equal(isPublic(restricted), true);
  assert.equal(isPublic({ ...restricted, accessConditions: { ...restricted.accessConditions, restrictions: null } }), false);
});

test('времена с московским смещением переводятся точно, неподтверждённые места остаются null', () => {
  const converted = normalizeEvent({
    ...workshop, startsAt: '2026-12-08T09:00:00+03:00', endsAt: '2026-12-08T10:00:00+03:00', timezone: 'Europe/Moscow',
    registeredCount: 0,
  });
  assert.equal(converted.startsAt, '2026-12-08T06:00:00.000Z');
  assert.equal(converted.capacity, null);
  assert.equal(converted.registeredCount, 0);
  assert.equal(converted.remainingSeats, null);
  assert.throws(() => normalizeEvent({ ...workshop, startsAt: '2026-02-31T12:00:00+07:00' }), /startsAt/);
  assert.throws(() => normalizeEvent({ ...workshop, startsAt: '2026-12-08T12:00:00' }), /startsAt/);
  assert.throws(() => normalizeEvent({ ...workshop, registrationUrl: 'javascript:alert(1)' }), /HTTPS/);
  assert.equal(registrationState(workshop, now), 'open');
  assert.equal(registrationState(workshop, new Date('2026-12-07T17:00:00Z')), 'closed');
  assert.equal(registrationState(postponed, now), 'closed');
});

test('CSV сохраняет кавычки, переносы, кодировку, числа и вложенные значения', () => {
  assert.deepEqual(parseCsv('\uFEFFid,slug,title,price,topics,description\r\n1,entry,"Тема, ""цитата""",0,"[""finance""]","Строка 1\nСтрока 2"\r\n'), [
    { id: '1', slug: 'entry', title: 'Тема, "цитата"', price: 0, topics: ['finance'], description: 'Строка 1\nСтрока 2' },
  ]);
  assert.throws(() => parseCsv('id,title\n1,"broken'), /кавычка/);
});

test('импорт удаляет дубли по ссылке и вносит изменённую запись в очередь проверки', () => {
  const url = 'https://example.org/organizer/event?id=1';
  const current = normalizeEvent({ ...workshop, sourceUrl: url });
  const incoming = { ...current, id: 'other', slug: 'duplicate', sourceUrl: `${url}&utm_source=search#program`, registrationStatus: 'closed' };
  const merged = mergeRows([current], [incoming]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].slug, current.slug);
  assert.equal(merged[0].registrationStatus, 'closed');
  assert.equal(merged[0].reviewStatus, 'pending');
  assert.deepEqual(mergeRows(merged, [incoming]), merged);
  assert.equal(mergeRows([], [current])[0].reviewStatus, 'pending');
});

test('импорт официального JSON-LD сохраняет статус источника и требует проверку условий', async () => {
  const url = 'https://example.org/events/official';
  const data = {
    '@context': 'https://schema.org',
    '@type': 'BusinessEvent',
    name: 'Стенд для проверки импорта',
    startDate: '2026-12-20T14:00:00',
    eventStatus: 'https://schema.org/EventPostponed',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    organizer: { name: 'Организатор проверки' },
    location: { name: 'Зал', address: { addressLocality: 'Новосибирск' } },
    offers: { url: '/register', price: 0, priceCurrency: 'RUB', availability: 'https://schema.org/SoldOut' },
  };
  const rows = await fetchSource({ url, type: 'jsonld', timezone: 'Asia/Novosibirsk' },
    async () => new Response(`<script type="application/ld+json">${JSON.stringify(data)}</script>`));
  const event = mergeRows([], rows)[0];
  assert.equal(event.startsAt, '2026-12-20T07:00:00.000Z');
  assert.equal(event.registrationUrl, 'https://example.org/register');
  assert.equal(event.registrationStatus, 'closed');
  assert.equal(event.eventStatus, 'postponed');
  assert.equal(event.verifiedAt, null);
  assert.equal(event.accessConditions, null);
  assert.ok(publicationIssues(event).length);
});

test('JSON-адаптер не принимает проверку редактора из внешнего ответа', async () => {
  const [event] = await fetchSource({ url: 'https://example.org/api/events', type: 'json' },
    async () => Response.json({ events: [workshop] }));
  assert.equal(event.reviewStatus, undefined);
  assert.equal(event.verifiedAt, undefined);
  assert.equal(event.accessConditions, undefined);
  assert.equal(mergeRows([], [event])[0].reviewStatus, 'pending');
  await assert.rejects(() => fetchSource({ url: 'https://example.org/api/events', type: 'json' },
    async () => new Response('', { status: 503 })), /503/);
});

test('конфигурация источников и каталог читаются с диска, ошибка записи сохраняет старые данные', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'skillmarket-test-'));
  try {
    const catalog = join(directory, 'catalog.json');
    const sources = join(directory, 'sources.json');
    await writeFile(sources, JSON.stringify([{ url: 'https://example.org/api/events', type: 'json' }]));
    await writeFile(catalog, '[]');
    assert.equal((await readSources(sources))[0].type, 'json');
    await updateCatalog((events) => mergeRows(events, [workshop]), catalog);
    const original = await readFile(catalog, 'utf8');
    assert.equal((await readCatalog(catalog))[0].slug, workshop.slug);
    await assert.rejects(() => updateCatalog((events) => [...events, ...events], catalog), /дубликат/);
    assert.equal(await readFile(catalog, 'utf8'), original);
    await writeFile(`${catalog}.lock`, '');
    await assert.rejects(() => updateCatalog(() => [], catalog), /EEXIST/);
    assert.equal(await readFile(catalog, 'utf8'), original);
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
});
