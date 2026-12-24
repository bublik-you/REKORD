import { CITY, FORMATS, GOALS, TOPICS, catalogWindow, isDay, isPast, overlapsDays, searchText } from './domain.mjs';
import { isPublishedGoogleForm } from './registration.mjs';

/** @typedef {import('./domain.mjs').EventRecord} EventRecord */
/** @typedef {Record<string, unknown>} Row */

/** @param {unknown} value @param {string} field @returns {Row} */
export function object(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${field}: ожидается объект`);
  }
  return /** @type {Row} */ (value);
}

/** @param {unknown} value @param {string} field */
function string(value, field) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') throw new Error(`${field}: ожидается строка`);
  return value.trim() || null;
}

/** @param {unknown} value @param {string} field */
function required(value, field) {
  const result = string(value, field);
  if (!result) throw new Error(`${field}: заполните поле`);
  return result;
}

/** @param {unknown} value @param {string} field */
function url(value, field) {
  const result = string(value, field);
  if (!result) return null;
  const parsed = URL.parse(result);
  if (parsed?.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error(`${field}: ожидается ссылка HTTPS`);
  }
  return parsed.href;
}

/** @param {unknown} value @param {string} field */
function instant(value, field) {
  const result = string(value, field);
  if (!result) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(result) ||
      !isDay(result.slice(0, 10)) || Number(result.slice(11, 13)) > 23 || !Number.isFinite(Date.parse(result))) {
    throw new Error(`${field}: используйте ISO 8601 с часовым поясом, например 2027-01-15T12:00:00+07:00`);
  }
  return new Date(result).toISOString();
}

/** @param {unknown} value @param {string} field @param {boolean} integer */
function amount(value, field, integer = true) {
  if (value == null || value === '') return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (integer && !Number.isSafeInteger(value))) {
    throw new Error(`${field}: ожидается неотрицательное число`);
  }
  return value;
}

/** @param {unknown} value @param {string} field */
function boolean(value, field) {
  if (value == null) return null;
  if (typeof value !== 'boolean') throw new Error(`${field}: используйте true, false или null`);
  return value;
}

/** @template {string} T @param {unknown} value @param {string} field @param {readonly T[]} allowed */
function choice(value, field, allowed) {
  const result = string(value, field);
  if (result === null) return null;
  const match = allowed.find((item) => item === result);
  if (!match) throw new Error(`${field}: допустимые значения — ${allowed.join(', ')}`);
  return match;
}

/** @template {object} T @param {T} value @returns {Array<keyof T & string>} */
function keys(value) {
  return /** @type {Array<keyof T & string>} */ (Object.keys(value));
}

/** @template T @param {unknown} value @param {string} field @param {(item: unknown) => T} parse */
function list(value, field, parse) {
  if (value == null) return null;
  if (!Array.isArray(value)) throw new Error(`${field}: ожидается массив`);
  return value.map(parse);
}

/** @param {unknown} value */
function speaker(value) {
  const row = object(value, 'speakers');
  return {
    name: required(row.name, 'speakers.name'),
    role: string(row.role, 'speakers.role'),
    company: string(row.company, 'speakers.company'),
    topic: string(row.topic, 'speakers.topic'),
    bio: string(row.bio, 'speakers.bio'),
    photo: url(row.photo, 'speakers.photo'),
  };
}

/** @param {unknown} value */
function programItem(value) {
  const row = object(value, 'program');
  return {
    title: required(row.title, 'program.title'),
    time: instant(row.time, 'program.time'),
    description: string(row.description, 'program.description'),
  };
}

/** @param {unknown} value */
function access(value) {
  if (value == null) return null;
  const row = object(value, 'accessConditions');
  return {
    summary: string(row.summary, 'accessConditions.summary'),
    restrictions: string(row.restrictions, 'accessConditions.restrictions'),
    freeAttendance: boolean(row.freeAttendance, 'accessConditions.freeAttendance'),
    openToPublic: boolean(row.openToPublic, 'accessConditions.openToPublic'),
    noPurchaseOrMembership: boolean(row.noPurchaseOrMembership, 'accessConditions.noPurchaseOrMembership'),
    noEligibilityOrSelection: boolean(row.noEligibilityOrSelection, 'accessConditions.noEligibilityOrSelection'),
    onsiteInCity: boolean(row.onsiteInCity, 'accessConditions.onsiteInCity'),
    evidence: string(row.evidence, 'accessConditions.evidence'),
  };
}

/** @param {unknown} value */
function contacts(value) {
  if (value == null) return null;
  const row = object(value, 'contacts');
  const email = string(row.email, 'contacts.email');
  if (email && !/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(email)) {
    throw new Error('contacts.email: некорректный адрес');
  }
  return { email, phone: string(row.phone, 'contacts.phone'), url: url(row.url, 'contacts.url') };
}

/** @param {unknown} value @param {string} field @param {readonly string[]} allowed */
function tagValues(value, field, allowed) {
  const tags = list(value, field, (item) => required(item, field));
  if (!tags) return null;
  for (const tag of tags) choice(tag, field, allowed);
  return [...new Set(tags)];
}

/** @param {unknown} value @returns {EventRecord} */
export function normalizeEvent(value) {
  const row = object(value, 'Мероприятие');
  const slug = required(row.slug, 'slug');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 120) {
    throw new Error('slug: используйте до 120 латинских букв, цифр и дефисов');
  }
  const startsAt = instant(row.startsAt, 'startsAt');
  const endsAt = instant(row.endsAt, 'endsAt');
  if (startsAt && endsAt && endsAt <= startsAt) throw new Error('endsAt: завершение должно быть позже начала');
  const timezone = string(row.timezone, 'timezone');
  if (timezone) new Intl.DateTimeFormat('ru', { timeZone: timezone });
  const verifiedAt = string(row.verifiedAt, 'verifiedAt');
  const verificationTime = verifiedAt && isDay(verifiedAt) ? verifiedAt : instant(verifiedAt, 'verifiedAt');
  return {
    id: required(row.id, 'id'),
    slug,
    title: required(row.title, 'title'),
    description: string(row.description, 'description'),
    shortDescription: string(row.shortDescription, 'shortDescription'),
    organizer: string(row.organizer, 'organizer'),
    organizerLogo: url(row.organizerLogo, 'organizerLogo'),
    coverImage: url(row.coverImage, 'coverImage'),
    speakers: list(row.speakers, 'speakers', speaker),
    startsAt, endsAt, timezone,
    city: string(row.city, 'city'),
    venue: string(row.venue, 'venue'),
    address: string(row.address, 'address'),
    floor: string(row.floor, 'floor'),
    hall: string(row.hall, 'hall'),
    price: amount(row.price, 'price', false),
    currency: string(row.currency, 'currency')?.toUpperCase() ?? null,
    accessConditions: access(row.accessConditions),
    registrationUrl: url(row.registrationUrl, 'registrationUrl'),
    registrationStatus: choice(row.registrationStatus, 'registrationStatus', /** @type {const} */ (['open', 'closed', 'not_required'])),
    registrationDeadline: instant(row.registrationDeadline, 'registrationDeadline'),
    registrationMode: choice(row.registrationMode, 'registrationMode', /** @type {const} */ (['google-form'])),
    registrationSuccessMessage: string(row.registrationSuccessMessage, 'registrationSuccessMessage'),
    capacity: amount(row.capacity, 'capacity'),
    registeredCount: amount(row.registeredCount, 'registeredCount'),
    remainingSeats: amount(row.remainingSeats, 'remainingSeats'),
    format: choice(row.format, 'format', keys(FORMATS)),
    attendanceMode: choice(row.attendanceMode, 'attendanceMode', /** @type {const} */ (['in-person', 'hybrid', 'online'])),
    topics: /** @type {EventRecord['topics']} */ (tagValues(row.topics, 'topics', keys(TOPICS))),
    goals: /** @type {EventRecord['goals']} */ (tagValues(row.goals, 'goals', keys(GOALS))),
    audience: string(row.audience, 'audience'),
    benefits: list(row.benefits, 'benefits', (item) => required(item, 'benefits')),
    program: list(row.program, 'program', programItem),
    contacts: contacts(row.contacts),
    sourceUrl: url(row.sourceUrl, 'sourceUrl'),
    verifiedAt: verificationTime,
    eventStatus: choice(row.eventStatus, 'eventStatus', /** @type {const} */ (['scheduled', 'postponed', 'cancelled'])),
    reviewStatus: choice(row.reviewStatus, 'reviewStatus', /** @type {const} */ (['pending', 'published', 'rejected'])) ?? 'pending',
  };
}

/** @param {EventRecord} event */
export function publicationIssues(event) {
  const issues = [];
  if (!event.sourceUrl || !event.verifiedAt || !event.accessConditions?.evidence) {
    issues.push('официальная страница, дата и основания проверки');
  }
  if (event.price !== 0 || event.currency !== 'RUB' || event.accessConditions?.freeAttendance !== true) {
    issues.push('подтверждённое бесплатное участие');
  }
  const admission = event.accessConditions;
  const disclosedEligibility = admission?.openToPublic === false && admission.noEligibilityOrSelection === false && !!admission.restrictions;
  if ((!disclosedEligibility && (admission?.openToPublic !== true || admission.noEligibilityOrSelection !== true)) || admission?.noPurchaseOrMembership !== true) {
    issues.push('открытый вход без покупки, членства, специальных статусов и отбора');
  }
  if (event.city !== CITY || admission?.onsiteInCity !== true || !event.attendanceMode || event.attendanceMode === 'online') {
    issues.push('подтверждённое очное участие в Новосибирске');
  }
  if (!event.startsAt || !event.timezone || !event.organizer || !event.eventStatus || !event.format) {
    issues.push('дата с часовым поясом, организатор, формат и статус события');
  }
  if (!event.description && !event.shortDescription) issues.push('описание мероприятия');
  if (event.registrationStatus === 'open' && !event.registrationUrl) issues.push('официальная ссылка на открытую регистрацию');
  if (event.registrationMode === 'google-form' && !isPublishedGoogleForm(event.registrationUrl)) {
    issues.push('опубликованная ссылка Google Формы для участников');
  }
  return issues;
}

/** @param {EventRecord} event */
export function isPublic(event) {
  return event.reviewStatus === 'published' && publicationIssues(event).length === 0;
}

/** @param {EventRecord} event @param {Date} now */
export function isUpcoming(event, now) {
  return isPublic(event) && event.eventStatus === 'scheduled' && !isPast(event, now) &&
    overlapsDays(event, catalogWindow(now));
}

/** @param {string} value */
export function canonicalSource(value) {
  const source = new URL(value);
  source.hash = '';
  source.pathname = source.pathname.replace(/\/+$/, '') || '/';
  for (const key of [...source.searchParams.keys()]) {
    if (/^(utm_.+|yclid|gclid|fbclid)$/i.test(key)) source.searchParams.delete(key);
  }
  source.searchParams.sort();
  return source.href;
}

/** @param {EventRecord} event */
function occurrenceKey(event) {
  if (!event.startsAt || !event.city) return null;
  return [searchText(event.title), event.startsAt, searchText(event.city)].join('|');
}

/** @param {EventRecord} a @param {EventRecord} b */
export function matchesRecord(a, b) {
  if (a.id === b.id) return true;
  if (a.sourceUrl && b.sourceUrl && canonicalSource(a.sourceUrl) === canonicalSource(b.sourceUrl)) return true;
  const occurrence = occurrenceKey(a);
  return !!occurrence && occurrence === occurrenceKey(b);
}

/** @param {unknown} value @param {string} field @returns {Row[]} */
export function eventRows(value, field = 'Импорт') {
  const rows = Array.isArray(value) ? value : object(value, field).events;
  if (!Array.isArray(rows)) throw new Error(`${field}: нужен массив мероприятий или объект с полем events`);
  return rows.map((row) => object(row, 'Мероприятие'));
}

/** @param {EventRecord[]} records @param {Row[]} rows */
export function mergeRows(records, rows) {
  const result = [...records];
  for (const row of rows) {
    const incoming = normalizeEvent({ ...row, reviewStatus: 'pending' });
    const index = result.findIndex((event) => matchesRecord(event, incoming));
    if (index < 0) {
      if (result.some((event) => event.slug === incoming.slug)) throw new Error(`Адрес ${incoming.slug} уже используется`);
      result.push(incoming);
      continue;
    }

    const current = result[index];
    const merged = normalizeEvent({ ...current, ...row, id: current.id, slug: current.slug, reviewStatus: current.reviewStatus });
    if (JSON.stringify(merged) === JSON.stringify(current)) continue;
    // Any changed official record is reviewed again before its new details go live.
    result[index] = { ...merged, reviewStatus: 'pending' };
  }
  return result;
}
