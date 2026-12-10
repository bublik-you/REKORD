import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { readCatalog } from '../lib/store.mjs';
import { demoEvents } from '../public/demo.mjs';
import { isPublic } from '../public/records.mjs';
import { registrationEndpoint } from '../public/registration.mjs';

const publicRoot = new URL('../public/', import.meta.url);
const target = new URL('../../work/skillmarket-pages/', import.meta.url);
const basePath = (process.argv[2] ?? '').replace(/\/$/, '');
if (basePath && !/^(?:\/[a-z\d][a-z\d._-]*)+$/i.test(basePath)) throw new Error('Неверный префикс GitHub Pages');
const release = process.env.SKILLMARKET_RELEASE ?? Date.now().toString(36);
if (!/^[a-z\d-]{1,100}$/i.test(release)) throw new Error('Неверный идентификатор версии сайта');
const version = `?v=${release}`;
const endpoint = registrationEndpoint(process.env.SKILLMARKET_REGISTRATION_ENDPOINT);
if (process.env.SKILLMARKET_REGISTRATION_ENDPOINT && !endpoint) throw new Error('Ожидается HTTPS-адрес обработчика регистрации');
const registrationConfig = endpoint ? ` data-registration-endpoint="${endpoint}"` : '';

const seed = await readCatalog(fileURLToPath(new URL('../data/events.json', import.meta.url)));
const published = seed.filter(isPublic);
if (seed.some((event) => event.reviewStatus === 'published' && !isPublic(event))) {
  throw new Error('Проверьте основания для публикации событий в data/events.json');
}
const sample = demoEvents(new Date());
const routes = [
  '', 'favorites/', 'demo/', 'demo/favorites/',
  ...published.map((event) => `events/${event.slug}/`),
  ...sample.flatMap((event) => [`demo/events/${event.slug}/`, `demo/registration/${event.slug}/`]),
];

const modules = ['app', 'calendar', 'demo', 'domain', 'records', 'registration', 'site', 'views'];
const fonts = ['golostext-OFL.txt', ...Array.from({ length: 6 }, (_, index) => `golos-${index}.ttf`)];
const fontRoot = new URL('../../dist/fonts/', import.meta.url);
let logo = '';
for (const name of ['logo.svg', 'logo.png', 'logo.webp']) {
  try {
    await readFile(new URL(name, publicRoot));
    logo = name;
    break;
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
  }
}

const template = await readFile(new URL('index.html', publicRoot), 'utf8');
const fontStyles = await readFile(new URL('golos.css', fontRoot), 'utf8');
const html = template
  .replace('<html lang="ru">', `<html lang="ru" data-hosting="pages" data-base-path="${basePath}" data-release="${release}"${registrationConfig}>`)
  .replace('<!-- brand-logo -->', logo ? `<img class="brand-logo" src="/assets/${logo}" alt="">` : '')
  .replace(/\b(href|src)="(\/[^"]*)"/g, (_, attribute, path) => {
    const url = path.startsWith('/assets/') ? path.replace(/\.mjs$/, '.js') + version : `${path.replace(/\/$/, '')}/`;
    return `${attribute}="${basePath}${url}"`;
  });

await rm(target, { recursive: true, force: true });
await mkdir(new URL('assets/fonts/', target), { recursive: true });
await Promise.all([
  ...modules.map(async (name) => {
    const script = await readFile(new URL(`${name}.mjs`, publicRoot), 'utf8');
    // Version nested imports as well as the module referenced from the HTML page.
    await writeFile(new URL(`assets/${name}.js`, target), script.replace(/(\.\/[a-z-]+)\.mjs\b/g, '$1.js' + version));
  }),
  ...fonts.map((name) => cp(new URL(name, fontRoot), new URL(`assets/fonts/${name}`, target))),
  writeFile(new URL('assets/fonts/golos.css', target), fontStyles.replace(/(golos-[0-5]\.ttf)\b/g, '$1' + version)),
  ...['style.css', ...(logo ? [logo] : [])].map((name) => cp(new URL(name, publicRoot), new URL(`assets/${name}`, target))),
  ...routes.map(async (route) => {
    const directory = new URL(route, target);
    await mkdir(directory, { recursive: true });
    await writeFile(new URL('index.html', directory), html);
  }),
  writeFile(new URL('catalog.json', target), JSON.stringify(published)),
  writeFile(new URL('404.html', target), html),
  writeFile(new URL('.nojekyll', target), ''),
]);

console.log(`Сборка GitHub Pages: ${fileURLToPath(target)}. Подтверждённых событий: ${published.length}.`);
