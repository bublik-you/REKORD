import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isPublic } from '../public/records.mjs';
import { readCatalog } from '../lib/store.mjs';

const source = new URL('../', import.meta.url);
const target = new URL('../../work/skillmarket-build/', import.meta.url);
const seed = await readCatalog(fileURLToPath(new URL('data/events.json', source)));
for (const event of seed) {
  if (event.reviewStatus === 'published' && !isPublic(event)) {
    throw new Error(`Проверьте основания для публикации ${event.slug}`);
  }
}

for (const path of ['skillmarket/data/', 'skillmarket/scripts/', 'dist/fonts/']) {
  await mkdir(new URL(path, target), { recursive: true });
}
const files = [
  'package.json', 'server.mjs', 'public', 'lib', 'README.md',
  'scripts/catalog.mjs', 'data/events.json', 'data/sources.json',
];
const fonts = ['golos.css', 'golostext-OFL.txt', ...Array.from({ length: 6 }, (_, index) => `golos-${index}.ttf`)];
await Promise.all([
  ...files.map((file) => cp(new URL(file, source), new URL(`skillmarket/${file}`, target), { recursive: true })),
  ...fonts.map((file) => cp(new URL(`../dist/fonts/${file}`, source), new URL(`dist/fonts/${file}`, target))),
]);
console.log(`Сборка готова: ${fileURLToPath(target)}`);
