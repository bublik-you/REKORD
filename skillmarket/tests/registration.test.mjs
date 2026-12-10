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
const lastSeat = { capacity: 20, registered: 19, remaining: 1, state: 'open' };
const full = { capacity: 20, registered: 20, remaining: 0, state: 'full' };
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
  assert.equal(event.capacity, 20);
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
  assert.equal(preflight.headers.get('access-control-allow-methods'), 'GET, POST, OPTIONS');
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
    return Response.json({ ok: true, requestId, responseId: 'private-test-response', availability: full });
  });
  assert.deepEqual(await confirmed.json(), { ok: true, saved: true, requestId, availability: full });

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
  const taken = await handleRegistration(request(payload), env, async () =>
    Response.json({ ok: false, code: 'full', availability: full }));
  assert.equal(taken.status, 409);
  assert.deepEqual(await taken.json(), { ok: false, code: 'full', availability: full });
});

test('Worker возвращает статус мест без персональных данных', async () => {
  const statusRequest = new Request(`https://worker.test/status?event=${eventSlug}`, {
    headers: { Origin: env.SKILLMARKET_SITE_ORIGIN },
  });
  const response = await handleRegistration(statusRequest, env, async (url, init) => {
    assert.equal(url, env.SKILLMARKET_SCRIPT_URL);
    assert.deepEqual(JSON.parse(String(init?.body)), {
      action: 'status', eventSlug, secret: env.SKILLMARKET_REGISTRATION_SECRET,
    });
    return Response.json({ ok: true, availability: { ...lastSeat, secret: 'private' } });
  });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { ok: true, availability: lastSeat });
  const broken = await handleRegistration(statusRequest, env, async () =>
    Response.json({ ok: true, availability: { ...full, state: 'open' } }));
  assert.equal(broken.status, 502);
});

/** @param {{ required?: boolean, existing?: number }} options */
async function mockAppsScript({ required = true, existing = 0 } = {}) {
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
  let accepting = true;
  let locked = false;
  let installed = false;
  let directResponses = existing;
  const form = {
    getId: () => 'test-form',
    getItems: () => questions,
    getItemById: (/** @type {number} */ id) => questions.find((item) => item.getId() === id),
    collectsEmail: () => false,
    isAcceptingResponses: () => accepting,
    setAcceptingResponses: (/** @type {boolean} */ value) => { accepting = value; },
    getResponses: () => Array(directResponses + submissions),
    createResponse: () => ({
      withItemResponse: (/** @type {{ id: number, value: string }} */ answer) => answers.push(answer),
      submit: () => {
        assert.equal(locked, true);
        assert.equal(accepting, true);
        submissions += 1;
        return { getId: () => 'test-response-id' };
      },
    }),
  };
  const handlers = runInNewContext(`${source}\n({ doPost, installCapacityTrigger, closeFullFormOnSubmit })`, {
    FormApp: { ItemType: { TEXT: 'TEXT' }, openById: (/** @type {string} */ id) => {
      assert.equal(id, 'test-form');
      return form;
    } },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (/** @type {string} */ key) => properties.get(key),
      setProperty: (/** @type {string} */ key, /** @type {string} */ value) => properties.set(key, value),
    }) },
    LockService: { getScriptLock: () => ({
      tryLock: () => {
        if (locked) return false;
        locked = true;
        return true;
      },
      waitLock: () => { locked = true; },
      releaseLock: () => { locked = false; },
    }) },
    ScriptApp: {
      getProjectTriggers: () => installed ? [{ getHandlerFunction: () => 'closeFullFormOnSubmit', getTriggerSourceId: () => 'test-form' }] : [],
      newTrigger: () => ({ forForm: () => ({ onFormSubmit: () => ({ create: () => {
        assert.equal(installed, false);
        installed = true;
      } }) }) }),
    },
    ContentService: { createTextOutput: (/** @type {string} */ body) => ({ setMimeType: () => body }), MimeType: { JSON: 'json' } },
  });
  /** @param {Record<string, unknown>} data */
  const post = (data) => JSON.parse(handlers.doPost({ postData: { contents: JSON.stringify({
    eventSlug, secret: env.SKILLMARKET_REGISTRATION_SECRET, ...data,
  }) } }));
  return {
    submit: (id = requestId) => post({ requestId: id, ...normalized }),
    status: () => post({ action: 'status' }),
    installTrigger: () => handlers.installCapacityTrigger(),
    directSubmit: () => {
      assert.equal(installed, true);
      assert.equal(accepting, true);
      directResponses += 1;
      handlers.closeFullFormOnSubmit({ source: form });
    },
    isAccepting: () => accepting,
    answers,
    submissionCount: () => submissions,
  };
}

test('Apps Script сопоставляет реальные идентификаторы вопросов и сохраняет один ответ при повторе', async () => {
  const script = await mockAppsScript();
  const first = script.submit();
  assert.deepEqual(first, {
    ok: true, requestId, responseId: 'test-response-id',
    availability: { capacity: 20, registered: 1, remaining: 19, state: 'open' },
  });
  assert.deepEqual(script.submit(), { ok: true, requestId, responseId: 'test-response-id' });
  assert.equal(script.submissionCount(), 1);
  assert.deepEqual(script.answers, [
    { id: 917, value: 'Ana Maria' }, { id: 31, value: 'D’Angelo' }, { id: 506, value: '23' },
  ]);
  const formWithOptionalFields = await mockAppsScript({ required: false });
  assert.equal(formWithOptionalFields.submit().ok, false);
  assert.equal(formWithOptionalFields.submissionCount(), 0);
});

test('двадцатая запись закрывает Google Форму и блокирует следующую заявку', async () => {
  const script = await mockAppsScript({ existing: 19 });
  assert.deepEqual(script.status(), { ok: true, availability: lastSeat });
  assert.deepEqual(script.submit().availability, full);
  assert.equal(script.isAccepting(), false);
  const next = script.submit('510b2220-bdb1-44b5-9564-bd70ab1703ef');
  assert.deepEqual(next, { ok: false, code: 'full', availability: full });
  assert.equal(script.submissionCount(), 1);
  assert.equal(script.submit().ok, true);
  assert.deepEqual(script.status(), { ok: true, availability: full });
});

test('триггер закрывает прямую Google Форму после двадцатого ответа и при установке на заполненную форму', async () => {
  const script = await mockAppsScript({ existing: 19 });
  script.installTrigger();
  script.installTrigger();
  assert.equal(script.isAccepting(), true);
  script.directSubmit();
  assert.equal(script.isAccepting(), false);
  assert.deepEqual(script.status(), { ok: true, availability: full });
  const alreadyFull = await mockAppsScript({ existing: 20 });
  alreadyFull.installTrigger();
  assert.equal(alreadyFull.isAccepting(), false);
});
