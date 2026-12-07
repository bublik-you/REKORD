import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { canonicalSource, eventRows, object } from '../public/records.mjs';

const jsonFields = new Set(['accessConditions', 'contacts', 'speakers', 'program', 'topics', 'goals', 'benefits']);
const numberFields = new Set(['price', 'capacity', 'registeredCount', 'remainingSeats']);

/** @param {string} input */
export function parseCsv(input) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let afterQuote = false;
  const source = input.replace(/^\uFEFF/, '');
  for (let index = 0; index <= source.length; index += 1) {
    const character = source[index] ?? '\n';
    if (inQuotes) {
      if (character !== '"') field += character;
      else if (source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        inQuotes = false;
        afterQuote = true;
      }
    } else if (character === ',' || character === '\n' || character === '\r') {
      row.push(field);
      field = '';
      afterQuote = false;
      if (character !== ',') {
        if (row.some((cell) => cell.trim())) rows.push(row);
        row = [];
        if (character === '\r' && source[index + 1] === '\n') index += 1;
      }
    } else if (character === '"' && !field && !afterQuote) {
      inQuotes = true;
    } else {
      if (afterQuote || character === '"') throw new Error('CSV: проверьте кавычки вокруг поля');
      field += character;
    }
  }
  if (inQuotes) throw new Error('CSV: незакрытая кавычка');
  const [header, ...records] = rows;
  if (!header) return [];
  const fields = header.map((field) => field.trim());
  if (fields.some((field) => !field) || new Set(fields).size !== fields.length) throw new Error('CSV: неверные заголовки');

  return records.map((cells, index) => {
    if (cells.length !== fields.length) throw new Error(`CSV: количество полей в строке данных ${index + 1} не совпадает с заголовком`);
    return Object.fromEntries(fields.map((key, column) => {
      const value = cells[column].trim();
      if (!value) return [key, null];
      if (jsonFields.has(key)) return [key, JSON.parse(value)];
      if (numberFields.has(key)) {
        if (!/^\d+(?:\.\d+)?$/.test(value)) throw new Error(`CSV: ${key} должно быть числом`);
        return [key, Number(value)];
      }
      return [key, value];
    }));
  });
}

/** @param {string} file */
export async function readImport(file) {
  const input = (await readFile(file, 'utf8')).replace(/^\uFEFF/, '');
  const extension = extname(file).toLowerCase();
  if (extension === '.csv') return parseCsv(input);
  if (extension === '.json') return eventRows(JSON.parse(input));
  throw new Error('Поддерживаются файлы JSON и CSV');
}

/** @typedef {{ type: 'json' | 'jsonld', url: string, timezone?: 'Asia/Novosibirsk' | 'Europe/Moscow' }} Source */
/** @typedef {Record<string, unknown>} Row */

/** @param {unknown} value @returns {Row} */
function properties(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? /** @type {Row} */ (value) : {};
}

/** @param {unknown} value */
function first(value) {
  return Array.isArray(value) ? /** @type {unknown} */ (value[0]) : value;
}

/** @param {unknown} value */
function scalar(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** @param {unknown} value @param {string} base */
function absoluteUrl(value, base) {
  const text = scalar(value);
  const url = text && (base ? URL.parse(text, base) : URL.parse(text));
  return url && url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
}

/** @param {unknown} value @param {Source['timezone']} timezone */
function sourceTime(value, timezone) {
  const text = scalar(value);
  if (!text || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return undefined;
  if (/(?:Z|[+-]\d{2}:\d{2})$/.test(text)) return text;
  if (timezone === 'Asia/Novosibirsk') return `${text}+07:00`;
  if (timezone === 'Europe/Moscow') return `${text}+03:00`;
  return undefined;
}

/** @param {unknown} value @returns {Row[]} */
function eventsFromGraph(value) {
  if (Array.isArray(value)) return value.flatMap(eventsFromGraph);
  const row = properties(value);
  const kinds = [row['@type']].flat().filter((kind) => typeof kind === 'string');
  if (kinds.some((kind) => /(?:^|\/)\w*Event$/.test(kind))) return [row];
  return eventsFromChildren(row['@graph']).concat(eventsFromChildren(row.itemListElement));
}

/** @param {unknown} value @returns {Row[]} */
function eventsFromChildren(value) {
  return Array.isArray(value) ? value.flatMap((item) => eventsFromGraph(properties(item).item ?? item)) : [];
}

/** @param {string} html @param {Source} source */
export function readJsonLd(html, source) {
  const rows = [];
  const blocks = html.matchAll(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi);
  for (const [, body] of blocks) {
    let graph;
    try {
      graph = JSON.parse(body);
    } catch {
      continue;
    }
    rows.push(...eventsFromGraph(graph));
  }
  return rows.flatMap((row) => {
    const title = scalar(row.name);
    if (!title) return [];
    const sourceUrl = absoluteUrl(row.url, source.url) ?? source.url;
    const key = createHash('sha256').update(canonicalSource(sourceUrl)).digest('hex').slice(0, 20);
    const organizer = properties(first(row.organizer));
    const location = properties(first(row.location));
    const address = properties(location.address);
    const image = first(row.image);
    const offer = Array.isArray(row.offers) && row.offers.length !== 1 ? {} : properties(first(row.offers));
    const price = scalar(offer.price) ?? offer.price;
    const availability = scalar(offer.availability)?.split('/').pop();
    const status = scalar(row.eventStatus)?.split('/').pop();
    const attendanceMode = scalar(row.eventAttendanceMode)?.split('/').pop();
    const registrationUrl = absoluteUrl(offer.url, sourceUrl);
    return [Object.fromEntries(Object.entries({
      id: `source-${key}`,
      slug: `event-${key}`,
      title,
      sourceUrl,
      description: scalar(row.description),
      organizer: scalar(organizer.name),
      coverImage: absoluteUrl(scalar(image) ?? properties(image).url, sourceUrl),
      organizerLogo: absoluteUrl(scalar(organizer.logo) ?? properties(organizer.logo).url, sourceUrl),
      startsAt: sourceTime(row.startDate, source.timezone),
      endsAt: sourceTime(row.endDate, source.timezone),
      timezone: source.timezone,
      city: scalar(address.addressLocality),
      venue: scalar(location.name),
      address: scalar(location.address) ?? scalar(address.streetAddress),
      price: typeof price === 'number' || typeof price === 'string' && /^\d+(?:\.\d+)?$/.test(price) ? Number(price) : undefined,
      currency: scalar(offer.priceCurrency),
      registrationUrl,
      registrationStatus: ['SoldOut', 'Discontinued', 'OutOfStock'].includes(availability ?? '') ? 'closed' :
        availability === 'InStock' && registrationUrl ? 'open' : undefined,
      eventStatus: status === 'EventCancelled' ? 'cancelled' : status === 'EventPostponed' ? 'postponed' :
        status === 'EventScheduled' || status === 'EventRescheduled' ? 'scheduled' : undefined,
      attendanceMode: attendanceMode === 'OfflineEventAttendanceMode' ? 'in-person' :
        attendanceMode === 'MixedEventAttendanceMode' ? 'hybrid' : attendanceMode === 'OnlineEventAttendanceMode' ? 'online' : undefined,
    }).filter(([, value]) => value !== undefined))];
  });
}

/** @param {string} file @returns {Promise<Source[]>} */
export async function readSources(file) {
  const input = JSON.parse(await readFile(file, 'utf8'));
  if (!Array.isArray(input)) throw new Error('Источники: ожидается массив настроек');
  return input.map((value) => {
    const row = object(value, 'Источник');
    const url = absoluteUrl(row.url, '');
    if (!url || (row.type !== 'json' && row.type !== 'jsonld')) {
      throw new Error('Источник: укажите точный HTTPS URL и тип json или jsonld');
    }
    const timezone = row.timezone;
    if (timezone !== undefined && timezone !== 'Asia/Novosibirsk' && timezone !== 'Europe/Moscow') {
      throw new Error('Источник: timezone должен быть Asia/Novosibirsk или Europe/Moscow');
    }
    return { type: row.type, url, timezone };
  });
}

/** @param {Response} response */
async function responseText(response) {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let length = 0;
  let text = '';
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) return text + decoder.decode();
    length += chunk.value.byteLength;
    if (length > 5_000_000) {
      await reader.cancel();
      throw new Error('Ответ источника превышает 5 МБ');
    }
    text += decoder.decode(chunk.value, { stream: true });
  }
}

/** @param {Source} source @param {typeof fetch} request */
export async function fetchSource(source, request = fetch) {
  const response = await request(source.url, {
    headers: { accept: source.type === 'json' ? 'application/json' : 'text/html' },
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const input = await responseText(response);
  if (source.type === 'jsonld') {
    const rows = readJsonLd(input, source);
    if (!rows.length) throw new Error('На странице нет событий в JSON-LD');
    return rows;
  }
  return eventRows(JSON.parse(input), 'JSON API').map((row) => {
    const { reviewStatus, verifiedAt, accessConditions, ...content } = row;
    return content;
  });
}
