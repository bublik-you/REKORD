import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eventRows, matchesRecord, normalizeEvent } from '../public/records.mjs';

/** @typedef {import('../public/domain.mjs').EventRecord} EventRecord */

const dataDirectory = fileURLToPath(new URL('../data/', import.meta.url));
const seedFile = join(dataDirectory, 'events.json');

export function catalogFile() {
  return resolve(process.env.SKILLMARKET_CATALOG || join(dataDirectory, 'catalog.local.json'));
}

/** @param {unknown} error */
function notFound(error) {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

/** @param {string} file */
export async function readCatalog(file = catalogFile()) {
  let content;
  try {
    content = await readFile(file, 'utf8');
  } catch (error) {
    if (!notFound(error) || file === seedFile) throw error;
    content = await readFile(seedFile, 'utf8');
  }
  const events = eventRows(JSON.parse(content), 'Каталог').map(normalizeEvent);
  assertUnique(events);
  return events;
}

/** @param {EventRecord[]} events */
function assertUnique(events) {
  const visited = /** @type {EventRecord[]} */ ([]);
  for (const event of events) {
    if (visited.some((item) => item.slug === event.slug || matchesRecord(item, event))) {
      throw new Error(`Каталог содержит дубликат ${event.slug}`);
    }
    visited.push(event);
  }
}

/** @param {(records: EventRecord[]) => EventRecord[]} update @param {string} file */
export async function updateCatalog(update, file = catalogFile()) {
  const directory = dirname(file);
  const lockPath = `${file}.lock`;
  const tempFile = join(directory, `.catalog-${randomUUID()}.tmp`);
  await mkdir(directory, { recursive: true });
  const lock = await open(lockPath, 'wx', 0o600);
  try {
    const current = await readCatalog(file);
    const events = update(current);
    assertUnique(events);
    if (JSON.stringify(events) !== JSON.stringify(current)) {
      await writeFile(tempFile, `${JSON.stringify(events, null, 2)}\n`, { flag: 'wx', mode: 0o600, flush: true });
      await rename(tempFile, file);
    }
    return events;
  } finally {
    await lock.close();
    await rm(lockPath, { force: true });
    await rm(tempFile, { force: true });
  }
}
