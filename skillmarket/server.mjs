import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { calendarFile } from './public/calendar.mjs';
import { demoEvents } from './public/demo.mjs';
import { isPublic, isUpcoming } from './public/records.mjs';
import { readCatalog } from './lib/store.mjs';
import { catalogWindow, isPast } from './public/domain.mjs';
import { registrationEndpoint } from './public/registration.mjs';

/** @typedef {import('node:http').IncomingMessage} Request */
/** @typedef {import('node:http').ServerResponse} Response */
/** @typedef {import('./public/domain.mjs').EventRecord} EventRecord */

const publicRoot = new URL('./public/', import.meta.url);
const fontsRoot = new URL('../dist/fonts/', import.meta.url);
const assetTypes = {
  'app.mjs': 'text/javascript; charset=utf-8',
  'domain.mjs': 'text/javascript; charset=utf-8',
  'registration.mjs': 'text/javascript; charset=utf-8',
  'site.mjs': 'text/javascript; charset=utf-8',
  'views.mjs': 'text/javascript; charset=utf-8',
  'style.css': 'text/css; charset=utf-8',
  'logo.svg': 'image/svg+xml',
  'logo.png': 'image/png',
  'logo.webp': 'image/webp',
};
const page = await readFile(new URL('index.html', publicRoot), 'utf8');

async function brandLogo() {
  for (const name of ['logo.svg', 'logo.png', 'logo.webp']) {
    try {
      await readFile(new URL(name, publicRoot));
      return `<img class="brand-logo" src="/assets/${name}" alt="">`;
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    }
  }
  return '';
}

const endpoint = registrationEndpoint(process.env.SKILLMARKET_REGISTRATION_ENDPOINT);
if (process.env.SKILLMARKET_REGISTRATION_ENDPOINT && !endpoint) throw new Error('Ожидается HTTPS-адрес обработчика регистрации');
const connectSources = endpoint ? `'self' ${new URL(endpoint).origin}` : "'self'";
const shell = page.replace('<!-- brand-logo -->', await brandLogo())
  .replace('<html lang="ru">', endpoint ? `<html lang="ru" data-registration-endpoint="${endpoint}">` : '<html lang="ru">');

/** @param {Request} request @param {Response} response */
function sendWith(request, response) {
  /** @param {number} status @param {string} contentType @param {string | Buffer} body @param {Record<string, string>} headers */
  return (status, contentType, body, headers = {}) => {
    response.writeHead(status, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': `default-src 'self'; connect-src ${connectSources}; img-src 'self' https:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
      ...headers,
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  };
}

const htmlType = 'text/html; charset=utf-8';
const jsonType = 'application/json; charset=utf-8';
const textType = 'text/plain; charset=utf-8';
const slugPattern = '[a-z0-9]+(?:-[a-z0-9]+)*';
const apiRoute = new RegExp(`^/api/(demo/)?(events|favorites)(?:/(${slugPattern})(/calendar\\.ics)?)?/?$`);
const pageRoute = new RegExp(`^/(demo(?:/|$))?(?:(favorites)/?|(events|registration)/(${slugPattern})/?)?$`);

/** @param {Date} now @param {boolean} demo @param {() => Promise<EventRecord[]>} load */
async function visibleRecords(now, demo, load) {
  return (demo ? demoEvents(now) : await load()).filter(isPublic);
}

/** @param {{ clock?: () => Date, load?: () => Promise<EventRecord[]> }} options */
export function makeServer({ clock = () => new Date(), load = readCatalog } = {}) {
  return createServer(async (request, response) => {
    const send = sendWith(request, response);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      send(405, textType, 'Метод недоступен', { Allow: 'GET, HEAD' });
      return;
    }
    const url = new URL(request.url ?? '/', 'http://localhost');
    const path = url.pathname;
    try {
      if (path.startsWith('/assets/')) {
        const name = path.slice('/assets/'.length);
        const fonts = /^fonts\/(golos\.css|golos-[0-5]\.ttf)$/.exec(name);
        const type = fonts ? (name.endsWith('.css') ? 'text/css; charset=utf-8' : 'font/ttf') :
          Object.hasOwn(assetTypes, name) ? assetTypes[/** @type {keyof typeof assetTypes} */ (name)] : null;
        if (!type) {
          send(404, textType, 'Файл не найден');
          return;
        }
        try {
          send(200, type, await readFile(fonts ? new URL(fonts[1], fontsRoot) : new URL(name, publicRoot)));
        } catch (error) {
          if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
          send(404, textType, 'Файл не найден');
        }
        return;
      }

      const api = apiRoute.exec(path);
      if (api) {
        const [, demoFolder, resource, slug, download] = api;
        const now = clock();
        const events = await visibleRecords(now, !!demoFolder, load);
        const headers = { 'Cache-Control': 'no-store' };
        if (resource === 'favorites' && !slug) {
          const slugs = new Set(url.searchParams.getAll('slug').slice(0, 100));
          send(200, jsonType, JSON.stringify({ events: events.filter((event) => slugs.has(event.slug)), now }), headers);
        } else if (slug && resource === 'events') {
          const event = events.find((item) => item.slug === slug);
          if (!event) send(404, jsonType, JSON.stringify({ error: 'Мероприятие не найдено' }), headers);
          else if (!download) send(200, jsonType, JSON.stringify({ event, now }), headers);
          else if (event.eventStatus !== 'scheduled' || isPast(event, now)) {
            send(404, textType, 'Файл для календаря недоступен', headers);
          } else {
            send(200, 'text/calendar; charset=utf-8', calendarFile(event, now, !!demoFolder), {
              ...headers, 'Content-Disposition': `attachment; filename="${event.slug}.ics"`,
            });
          }
        } else if (resource === 'events') {
          const upcoming = events.filter((event) => isUpcoming(event, now));
          send(200, jsonType, JSON.stringify({ events: upcoming, now, window: catalogWindow(now) }), headers);
        } else send(404, jsonType, JSON.stringify({ error: 'Страница не найдена' }), headers);
        return;
      }

      if (path.startsWith('/api/')) {
        send(404, jsonType, JSON.stringify({ error: 'Страница не найдена' }));
        return;
      }
      const match = pageRoute.exec(path);
      if (!match || match[3] === 'registration' && !match[1]) {
        send(404, htmlType, shell);
      } else if (match[4]) {
        const events = await visibleRecords(clock(), !!match[1], load);
        send(events.some((event) => event.slug === match[4]) ? 200 : 404, htmlType, shell);
      } else send(200, htmlType, shell);
    } catch (error) {
      console.error('Ошибка Skillmarket', error instanceof Error ? error.message : String(error));
      if (path.startsWith('/api/')) send(503, jsonType, JSON.stringify({ error: 'Каталог временно недоступен' }));
      else send(503, htmlType, shell);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = process.env.HOST ?? '0.0.0.0';
  const port = Number(process.env.PORT ?? 3000);
  makeServer().listen(port, host, () => console.log(`Skillmarket слушает ${host}:${port}`));
}
