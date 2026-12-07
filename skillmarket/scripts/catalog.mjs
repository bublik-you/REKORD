import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { fetchSource, readImport, readSources } from '../lib/import.mjs';
import { mergeRows, normalizeEvent, object, publicationIssues } from '../public/records.mjs';
import { readCatalog, updateCatalog } from '../lib/store.mjs';

/** @typedef {import('../public/domain.mjs').EventRecord} EventRecord */
const defaultSources = fileURLToPath(new URL('../data/sources.json', import.meta.url));

/** @param {EventRecord[]} records @param {string | undefined} identifier */
function find(records, identifier) {
  if (!identifier) throw new Error('Укажите id или slug мероприятия');
  const event = records.find((item) => item.slug === identifier || item.id === identifier);
  if (!event) throw new Error(`Мероприятие ${identifier} отсутствует в каталоге`);
  return event;
}

/** @param {EventRecord} event */
function publish(event) {
  const issues = publicationIssues(event);
  if (issues.length) throw new Error(`Для публикации проверьте ${issues.join('; ')}`);
  return { ...event, reviewStatus: /** @type {const} */ ('published') };
}

/** @param {string | undefined} command @param {string[]} args */
async function run(command, args) {
  const [target, file, flag] = args;
  switch (command) {
    case 'list': {
      const events = await readCatalog();
      console.table(events.filter((event) => !target || event.reviewStatus === target).map(
        ({ slug, title, startsAt, reviewStatus, eventStatus }) => ({ slug, title, startsAt, reviewStatus, eventStatus }),
      ));
      break;
    }
    case 'show':
      console.log(JSON.stringify(find(await readCatalog(), target), null, 2));
      break;
    case 'import': {
      if (!target) throw new Error('Укажите файл .json или .csv');
      const rows = await readImport(target);
      const events = await updateCatalog((current) => mergeRows(current, rows));
      console.log(`Обработано записей: ${rows.length}. На проверке: ${events.filter((event) => event.reviewStatus === 'pending').length}.`);
      break;
    }
    case 'edit': {
      if (!file || flag && flag !== '--publish') throw new Error('Использование: edit <slug> <patch.json> [--publish]');
      const patch = object(JSON.parse(await readFile(file, 'utf8')), 'Изменения');
      await updateCatalog((events) => {
        const current = find(events, target);
        const edited = normalizeEvent({ ...current, ...patch, id: current.id, slug: current.slug, reviewStatus: 'pending' });
        return events.map((event) => event === current ? flag === '--publish' ? publish(edited) : edited : event);
      });
      console.log(flag === '--publish' ? 'Изменения опубликованы.' : 'Изменения сохранены для проверки.');
      break;
    }
    case 'publish':
    case 'reject': {
      await updateCatalog((events) => {
        const current = find(events, target);
        const next = command === 'publish' ? publish(current) : { ...current, reviewStatus: /** @type {const} */ ('rejected') };
        return events.map((event) => event === current ? next : event);
      });
      console.log(command === 'publish' ? 'Мероприятие опубликовано.' : 'Мероприятие снято с публикации.');
      break;
    }
    case 'update': {
      const sources = await readSources(target ?? defaultSources);
      if (!sources.length) {
        console.log('Источники пока не подключены. Импортируйте проверенные записи или добавьте официальные источники.');
        break;
      }
      const results = await Promise.allSettled(sources.map((source) => fetchSource(source)));
      for (const [index, result] of results.entries()) {
        if (result.status === 'fulfilled') {
          try {
            await updateCatalog((events) => mergeRows(events, result.value));
            console.log(`${sources[index].url}: обработано записей — ${result.value.length}`);
            continue;
          } catch (error) {
            console.error(`${sources[index].url}: ${error instanceof Error ? error.message : 'записи не импортированы'}`);
          }
        } else {
          console.error(`${sources[index].url}: ${result.reason instanceof Error ? result.reason.message : 'источник недоступен'}`);
        }
        process.exitCode = 1;
      }
      break;
    }
    default:
      console.log('Команды: list [pending|published|rejected], show <slug>, import <файл>, edit <slug> <patch.json> [--publish], publish <slug>, reject <slug>, update [sources.json]');
      if (command && command !== '--help') process.exitCode = 1;
  }
}

run(process.argv[2], process.argv.slice(3)).catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
