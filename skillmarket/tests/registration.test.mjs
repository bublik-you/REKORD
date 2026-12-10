import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { handleRegistration } from '../integrations/google-forms/worker.mjs';
import { readCatalog } from '../lib/store.mjs';
import { filterEvents, readFilters } from '../public/domain.mjs';
import { isUpcoming } from '../public/records.mjs';
import { isPublishedGoogleForm, validateRegistration } from '../public/registration.mjs';

const requestId = '510b2220-bdb1-44b5-9564-bd70ab1703ee';
const eventSlug = 'skillmarket-intro';
const payload = { requestId, eventSlug, firstName: '  Ana  Maria  ', lastName: '  D’Angelo ', age: '23' };
const normalized = { firstName: 'Ana Maria', lastName: 'D’Angelo', age: 23 };
const env = {
  SKILLMARKET_SITE_ORIGIN: 'https://skillmarket.test',
  SKILLMARKET_EVENT_SLUG: eventSlug,
  SKILLMARKET_SCRIPT_URL: 'https://script.google.com/macros/s/test-deployment/exec',
  SKILLMARKET_REGISTRATION_SECRET: 'test-secret',
};

/** @param {unknown} body @param {string} origin */
function request(body, origin = env.SKILLMARKET_SITE_ORIGIN) {
  return new Request('https://worker.test/register', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

test('опубликованная встреча появляется в основной афише и фильтруется по данным организатора', async () => {
  const seed = await readCatalog(fileURLToPath(new URL('../data/events.json', import.meta.url)));
  const [event, ...duplicates] = seed.filter((item) => item.slug === eventSlug);
  assert.ok(event);
  assert.deepEqual(duplicates, []);
  const now = new Date('2026-12-10T06:00:00Z');
  assert.equal(isUpcoming(event, now), true);
  assert.equal(event.startsAt, '2026-12-15T10:00:00.000Z');
  assert.equal(event.title, 'Знакомство со SkillMarket');
  assert.equal(event.endsAt, null);
  assert.equal(event.capacity, null);
  assert.equal(event.address, 'Новосибирск, ул. Ленина, 71');
  assert.equal(event.speakers?.[0].name, 'Артем Павлов');
  assert.ok(event.program?.every((item) => item.time === null));
  assert.equal(isPublishedGoogleForm(event.registrationUrl), true);
  assert.equal(isPublishedGoogleForm('https://docs.google.com/forms/d/private-form/edit'), false);

  const interests = { goals: [], topics: [] };
  const filters = readFilters(new URLSearchParams('q=Артем+Павлов&topic=teamwork&date=week&registration=open'), interests);
  assert.deepEqual(filterEvents([event], filters, interests, now), [event]);
  assert.equal(isUpcoming(event, new Date('2026-12-15T10:00:00Z')), false);
});

test('валидация оставляет имена на любом языке и требует положительный целый возраст', () => {
  assert.deepEqual(validateRegistration(payload), { data: normalized, errors: {} });
  assert.equal(Object.keys(validateRegistration({}).errors).length, 3);
  for (const age of [0, '-1', 1.5, '2e1', '', '9007199254740992']) {
    assert.ok(validateRegistration({ ...normalized, age }).errors.age, String(age));
  }
});

test('Worker отвечает на CORS preflight и отклоняет посторонние источники и неполные данные', async () => {
  const preflight = await handleRegistration(new Request('https://worker.test/register', {
    method: 'OPTIONS', headers: { Origin: env.SKILLMARKET_SITE_ORIGIN },
  }), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), env.SKILLMARKET_SITE_ORIGIN);
  assert.equal(preflight.headers.get('access-control-allow-headers'), 'Content-Type');

  /** @type {typeof fetch} */
  const failIfCalled = async () => assert.fail('Запрос с неверными данными дошёл до скрипта');
  const denied = await handleRegistration(request(payload, 'https://unrelated.test'), env, failIfCalled);
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
  assert.equal((await handleRegistration(request({ ...payload, age: 0 }), env, failIfCalled)).status, 400);
});

test('Worker подтверждает запись только после подтверждения от Apps Script', async () => {
  const confirmed = await handleRegistration(request(payload), env, async (url, init) => {
    assert.equal(url, env.SKILLMARKET_SCRIPT_URL);
    assert.equal(init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(init?.body)), {
      requestId, eventSlug, secret: env.SKILLMARKET_REGISTRATION_SECRET, ...normalized,
    });
    return Response.json({ ok: true, requestId, responseId: 'private-test-response' });
  });
  assert.deepEqual(await confirmed.json(), { ok: true, saved: true, requestId });

  for (const unconfirmed of [
    Response.json({ ok: true, requestId }),
    Response.json({ ok: true, requestId: 'other-request', responseId: 'other-response' }),
    Response.json({ ok: false }),
    new Response('<html/>'),
  ]) {
    const result = await handleRegistration(request(payload), env, async () => unconfirmed);
    assert.equal(result.status, 502);
    assert.equal((await result.json()).ok, false);
  }
  const closed = await handleRegistration(request(payload), env, async () => Response.json({ ok: false, code: 'closed' }));
  assert.equal(closed.status, 409);
});

/** @param {boolean} required */
async function mockAppsScript(required = true) {
  const source = await readFile(new URL('../integrations/google-forms/Code.gs', import.meta.url), 'utf8');
  const properties = new Map([
    ['SKILLMARKET_FORM_ID', 'test-form'],
    ['SKILLMARKET_EVENT_SLUG', eventSlug],
    ['SKILLMARKET_REGISTRATION_SECRET', env.SKILLMARKET_REGISTRATION_SECRET],
    ['SKILLMARKET_CLOSES_AT', '2099-12-15T17:00:00+07:00'],
  ]);
  const questions = [[506, 'Возраст'], [917, 'Имя'], [31, 'Фамилия']].map(([id, title]) => ({
    getTitle: () => title,
    getType: () => 'TEXT',
    getId: () => id,
    asTextItem: () => ({ isRequired: () => required, createResponse: (/** @type {string} */ value) => ({ id, value }) }),
  }));
  /** @type {Array<{ id: number, value: string }>} */
  const answers = [];
  let submissions = 0;
  const form = {
    getItems: () => questions,
    getItemById: (/** @type {number} */ id) => questions.find((item) => item.getId() === id),
    collectsEmail: () => false,
    isAcceptingResponses: () => true,
    createResponse: () => ({
      withItemResponse: (/** @type {{ id: number, value: string }} */ answer) => answers.push(answer),
      submit: () => {
        submissions += 1;
        return { getId: () => 'test-response-id' };
      },
    }),
  };
  const doPost = runInNewContext(`${source}\ndoPost`, {
    FormApp: { ItemType: { TEXT: 'TEXT' }, openById: (/** @type {string} */ id) => {
      assert.equal(id, 'test-form');
      return form;
    } },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (/** @type {string} */ key) => properties.get(key),
      setProperty: (/** @type {string} */ key, /** @type {string} */ value) => properties.set(key, value),
    }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    ContentService: { createTextOutput: (/** @type {string} */ body) => ({ setMimeType: () => body }), MimeType: { JSON: 'json' } },
  });
  return {
    submit: () => JSON.parse(doPost({ postData: { contents: JSON.stringify({
      requestId, eventSlug, secret: env.SKILLMARKET_REGISTRATION_SECRET, ...normalized,
    }) } })),
    answers,
    submissionCount: () => submissions,
  };
}

test('Apps Script сопоставляет реальные идентификаторы вопросов и сохраняет один ответ при повторе', async () => {
  const script = await mockAppsScript();
  const first = script.submit();
  assert.deepEqual(first, { ok: true, requestId, responseId: 'test-response-id' });
  assert.deepEqual(script.submit(), first);
  assert.equal(script.submissionCount(), 1);
  assert.deepEqual(script.answers, [
    { id: 917, value: 'Ana Maria' }, { id: 31, value: 'D’Angelo' }, { id: 506, value: '23' },
  ]);
  const formWithOptionalFields = await mockAppsScript(false);
  assert.equal(formWithOptionalFields.submit().ok, false);
  assert.equal(formWithOptionalFields.submissionCount(), 0);
});
