import { DATE_OPTIONS, FORMATS, GOALS, TOPICS, filterEvents, readFilters, writeFilters } from './domain.mjs';
import { card, catalogLayout, countText, dateText, detailLayout, emptyState, esc, filterDialog, icon, interestDialog, interestLabels } from './views.mjs';
import { basePath, onPages, siteRelease, siteRoute, siteUrl } from './site.mjs';
import { bindRegistrationForm, registrationEndpoint } from './registration.mjs';

/** @typedef {import('./domain.mjs').EventRecord} EventRecord */
/** @typedef {import('./domain.mjs').Filters} Filters */
/** @typedef {import('./domain.mjs').Interests} Interests */
/** @typedef {{ events: EventRecord[], now: string }} EventList */
/** @typedef {{ event: EventRecord, now: string }} EventPage */
/** @typedef {{ href: string, scroll: number }} ReturnPosition */
/** @typedef {{ seen: boolean } & Interests} Preferences */

/** @template {typeof HTMLElement} T @param {string} selector @param {T} elementType @returns {InstanceType<T>} */
function element(selector, elementType) {
  const found = document.querySelector(selector);
  if (!(found instanceof elementType)) throw new Error(`Элемент ${selector} отсутствует`);
  return /** @type {InstanceType<T>} */ (found);
}

const app = element('#app', HTMLElement);
const goalsDialog = element('#interests-dialog', HTMLDialogElement);
const filtersDialog = element('#filters-dialog', HTMLDialogElement);
const shareDialog = element('#share-dialog', HTMLDialogElement);
const toast = element('#toast', HTMLElement);
const registrationUrl = registrationEndpoint(document.documentElement.dataset.registrationEndpoint);
const path = siteRoute(location.pathname);
const demo = path === '/demo' || path.startsWith('/demo/');
const home = demo ? '/demo' : '/';
const favoritesUrl = demo ? '/demo/favorites' : '/favorites';
const api = demo ? '/api/demo' : '/api';
const scope = demo ? 'demo' : 'live';
const favoriteKey = `skillmarket:favorites:${scope}`;
const preferenceKey = 'skillmarket:interests';
const returnKey = `skillmarket:return:${scope}`;
const catalogKey = `skillmarket:catalog:${scope}`;
const restoreKey = `skillmarket:restore:${scope}`;
const eventRoute = /^\/(?:demo\/)?(events|registration)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(path);
const catalog = path === home;
const favorites = path === favoritesUrl;

/** @param {'localStorage' | 'sessionStorage'} storage @param {string} key @returns {unknown} */
function stored(storage, key) {
  try {
    return JSON.parse(window[storage].getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

/** @param {'localStorage' | 'sessionStorage'} storage @param {string} key @param {unknown} value */
function save(storage, key, value) {
  try {
    window[storage].setItem(key, JSON.stringify(value));
  } catch {
    // Keep the current session usable when browser storage is unavailable.
  }
}

/** @param {unknown} value @returns {Record<string, unknown>} */
function fields(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? /** @type {Record<string, unknown>} */ (value) : {};
}

/** @param {unknown} value @returns {string[]} */
function strings(value) {
  return Array.isArray(value) ? [...new Set(value.filter((item) => typeof item === 'string'))] : [];
}

/** @returns {Preferences} */
function preferencesFromStorage() {
  const value = fields(stored('localStorage', preferenceKey));
  const params = new URLSearchParams();
  for (const goal of strings(value.goals)) params.append('goal', goal);
  for (const topic of strings(value.topics)) params.append('topic', topic);
  const { goals, topics } = readFilters(params, { goals: [], topics: [] });
  return { seen: value.seen === true, goals, topics };
}

let preferences = preferencesFromStorage();
let saved = new Set(strings(stored('localStorage', favoriteKey)));
let filters = readFilters(new URLSearchParams(location.search), preferences);
let events = /** @type {EventRecord[]} */ ([]);
let detail = /** @type {EventRecord | null} */ (null);
let now = new Date();
let status = /** @type {'loading' | 'ready' | 'error'} */ ('loading');
let openedFirst = false;
let toastTimer = 0;
let fetchSequence = 0;

class HttpError extends Error {
  /** @param {number} status */
  constructor(status) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

/** @template T @param {string} url @returns {Promise<T>} */
async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new HttpError(response.status);
  return response.json();
}

/** @returns {Promise<EventList>} */
async function pageRecords() {
  const time = new Date();
  const records = demo
    ? (await import('./demo.mjs')).demoEvents(time)
    : await get(`${basePath}/catalog.json?v=${encodeURIComponent(siteRelease)}`);
  if (!Array.isArray(records)) throw new Error('В сборке отсутствует каталог событий');
  return { events: records, now: time.toISOString() };
}

/** @param {unknown} value */
function safeReturnUrl(value) {
  if (typeof value !== 'string') return null;
  const url = URL.parse(value, location.origin);
  if (url?.origin !== location.origin || basePath && !url.pathname.startsWith(`${basePath}/`)) return null;
  const route = siteRoute(url.pathname);
  return [home, favoritesUrl].includes(route) ? siteUrl(route) + url.search : null;
}

/** @returns {ReturnPosition | null} */
function returnPosition() {
  const value = fields(stored('sessionStorage', returnKey));
  const href = safeReturnUrl(value.href);
  return href && typeof value.scroll === 'number' && Number.isFinite(value.scroll) ? { href, scroll: value.scroll } : null;
}

function setupNavigation() {
  const savedCatalog = safeReturnUrl(stored('sessionStorage', catalogKey));
  for (const link of document.querySelectorAll('a[data-home]')) {
    link.setAttribute('href', catalog ? siteUrl(home) : savedCatalog ?? siteUrl(home));
  }
  for (const link of document.querySelectorAll('a[data-favorites]')) link.setAttribute('href', siteUrl(favoritesUrl));
  for (const link of document.querySelectorAll(`[data-nav="${favorites ? 'favorites' : 'home'}"]`)) {
    link.setAttribute('aria-current', 'page');
  }
  element('[data-city]', HTMLElement).insertAdjacentHTML('afterbegin', icon('pin'));
  element('.header-interests', HTMLButtonElement).insertAdjacentHTML('afterbegin', icon('sliders'));
  element('.mobile-nav [data-nav="home"]', HTMLAnchorElement).insertAdjacentHTML('afterbegin', icon('calendar'));
  element('.mobile-nav [data-nav="favorites"]', HTMLAnchorElement).insertAdjacentHTML('afterbegin', icon('bookmark'));
  element('.mobile-nav button', HTMLButtonElement).insertAdjacentHTML('afterbegin', icon('sliders'));
  if (demo) {
    element('#demo-banner', HTMLElement).hidden = false;
    const footer = element('#footer-link', HTMLAnchorElement);
    footer.href = siteUrl('/');
    footer.textContent = 'Вернуться в афишу';
  }
}

/** @param {string} message */
function notify(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('visible');
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 2600);
}

/** @param {HTMLDialogElement} dialog */
function showDialog(dialog) {
  if (dialog.open) return;
  dialog.showModal();
  document.body.classList.add('modal-open');
}

for (const dialog of [goalsDialog, filtersDialog, shareDialog]) {
  dialog.addEventListener('close', () => document.body.classList.remove('modal-open'));
}

goalsDialog.addEventListener('close', () => {
  if (openedFirst && !preferences.seen) {
    preferences = { ...preferences, seen: true };
    save('localStorage', preferenceKey, preferences);
    if (catalog && filters.view !== 'all') applyFilters({ ...filters, view: 'all', sort: 'soonest' });
  }
  openedFirst = false;
});

function openInterests() {
  if (goalsDialog.open) return;
  openedFirst = !preferences.seen;
  goalsDialog.innerHTML = interestDialog(preferences, openedFirst);
  showDialog(goalsDialog);
}

function saveInterests() {
  const params = new URLSearchParams();
  for (const button of goalsDialog.querySelectorAll('button[aria-pressed="true"]')) {
    if (button instanceof HTMLButtonElement && button.dataset.goal) params.append('goal', button.dataset.goal);
    if (button instanceof HTMLButtonElement && button.dataset.topic) params.append('topic', button.dataset.topic);
  }
  const selected = readFilters(params, preferences);
  preferences = { seen: true, goals: selected.goals, topics: selected.topics };
  save('localStorage', preferenceKey, preferences);
  goalsDialog.close();
  if (catalog) {
    const selectedAny = !!(preferences.goals.length || preferences.topics.length);
    applyFilters({ ...filters, view: selectedAny ? 'personal' : 'all', sort: selectedAny ? 'recommended' : 'soonest' });
  } else notify('Интересы сохранены');
}

/** @param {Filters} next */
function applyFilters(next) {
  filters = next;
  const query = writeFilters(filters);
  const href = `${siteUrl(home)}?${query}`;
  history.replaceState(history.state, '', href);
  save('sessionStorage', catalogKey, href);
  renderCatalogControls();
  renderResults();
}

/** @param {boolean} preserveQuery @returns {Filters} */
function resetFilters(preserveQuery) {
  return {
    ...readFilters(new URLSearchParams(), preferences),
    view: filters.view,
    sort: filters.sort,
    query: preserveQuery ? filters.query : '',
  };
}

/** @param {Filters} active */
function filterChips(active) {
  const chips = [];
  if (active.date !== 'any') {
    const customRange = [active.from ? `с ${dateText(active.from)}` : '', active.to ? `по ${dateText(active.to)}` : ''].filter(Boolean).join(' ');
    chips.push({ name: 'date', value: '', label: active.date === 'custom' && customRange ? customRange : DATE_OPTIONS[active.date] });
  }
  for (const goal of active.goals) chips.push({ name: 'goal', value: goal, label: GOALS[goal].short });
  for (const topic of active.topics) chips.push({ name: 'topic', value: topic, label: TOPICS[topic] });
  for (const format of active.formats) chips.push({ name: 'format', value: format, label: FORMATS[format] });
  for (const organizer of active.organizers) chips.push({ name: 'organizer', value: organizer, label: organizer });
  if (active.registrationOpen) chips.push({ name: 'registration', value: 'open', label: 'Регистрация открыта' });
  return chips;
}

/** @param {string} key @param {string} value */
function removeFilter(key, value) {
  const query = writeFilters(filters);
  if (key === 'date') {
    query.delete('date');
    query.delete('from');
    query.delete('to');
  } else query.delete(key, value);
  applyFilters(readFilters(query, preferences));
  const next = document.querySelector('#selected-filters button');
  if (next instanceof HTMLButtonElement) next.focus();
  else element('[data-action="filters"]', HTMLButtonElement).focus();
}

function renderCatalogControls() {
  const search = element('#search', HTMLInputElement);
  if (document.activeElement !== search || search.value.trim() !== filters.query) search.value = filters.query;
  element('.search-clear', HTMLButtonElement).hidden = !search.value;
  for (const button of document.querySelectorAll('button[data-date]')) {
    if (button instanceof HTMLButtonElement) button.setAttribute('aria-pressed', String(button.dataset.date === filters.date));
  }
  for (const button of document.querySelectorAll('[data-view]')) {
    if (button instanceof HTMLButtonElement) button.setAttribute('aria-pressed', String(button.dataset.view === filters.view));
  }
  element('#sort', HTMLSelectElement).value = filters.sort;

  const labels = interestLabels(preferences);
  const interestLine = element('#interest-summary', HTMLElement);
  interestLine.innerHTML = labels.length ?
    `<span class="interest-icon">${icon('sparkle')}</span><span class="interest-selected">${esc(labels.join(' · '))}</span>
     <button class="text-button" type="button" data-action="interests">Изменить</button>` :
    `<button class="text-button" type="button" data-action="interests">${icon('sparkle')} Настроить интересы</button>`;

  const selected = filterChips(filters);
  const badge = element('#filter-count', HTMLElement);
  badge.textContent = String(selected.length);
  badge.hidden = selected.length === 0;
  element('#selected-filters', HTMLElement).innerHTML = selected.map(({ name, value, label }) =>
    `<button type="button" class="selected-chip" data-remove-filter="${name}" data-value="${esc(value)}"
       aria-label="Снять фильтр «${esc(label)}»">${esc(label)}${icon('close')}</button>`).join('');
}

function loading() {
  return `<div class="loading-state" role="status"><span class="spinner"></span>Загружаем события…</div>`;
}

function failed() {
  return emptyState('info', 'Не удалось загрузить события', 'Повтори попытку через несколько секунд.',
    '<button type="button" class="button button-primary" data-action="retry">Повторить попытку</button>');
}

function notFound() {
  document.title = 'Страница не найдена — Skillmarket';
  app.innerHTML = emptyState('pin', 'Страница не найдена', 'В афише можно выбрать другое мероприятие.',
    `<a class="button button-primary" href="${siteUrl(home)}">К афише${icon('right')}</a>`);
}

/** @param {EventRecord[]} list @param {boolean} personalized */
function cardGrid(list, personalized) {
  return `<div class="event-grid">${list.map((event) => card(event, demo ? '/demo' : '', saved.has(event.slug), now, preferences, personalized)).join('')}</div>`;
}

function renderResults() {
  const results = element('#results', HTMLElement);
  const count = element('#result-count', HTMLElement);
  results.setAttribute('aria-busy', String(status === 'loading'));
  if (status !== 'ready') {
    count.textContent = '';
    results.innerHTML = status === 'loading' ? loading() : failed();
    return;
  }
  const visible = filterEvents(events, filters, preferences, now);
  count.textContent = countText(visible.length);
  if (visible.length) {
    results.innerHTML = cardGrid(visible, filters.view === 'personal' || filters.sort === 'recommended');
  } else if (!events.length) {
    results.innerHTML = emptyState('calendar', 'Пока нет подтверждённых событий',
      'Здесь появятся бесплатные очные события после проверки у организаторов.',
      !demo ? `<a class="button button-outline" href="${siteUrl('/demo')}">Посмотреть демо${icon('right')}</a>` : '');
  } else if (filterChips(filters).length || filters.query) {
    results.innerHTML = emptyState('search', 'Ничего не найдено', 'Измени запрос или сними часть фильтров.',
      '<button class="button button-outline" type="button" data-action="reset">Сбросить фильтры</button>');
  } else {
    results.innerHTML = emptyState('sparkle', 'Пока нет событий по твоим интересам', 'Можно посмотреть всю афишу или изменить цели.',
      '<button class="button button-outline" type="button" data-view="all">Все события</button>');
  }
}

/** @param {Filters} draft */
function openFilters(draft = filters) {
  const organizers = [...new Set([...events.flatMap((event) => event.organizer ? [event.organizer] : []), ...draft.organizers])]
    .sort((a, b) => a.localeCompare(b, 'ru'));
  filtersDialog.innerHTML = filterDialog(draft, organizers);
  showDialog(filtersDialog);
  updateDraft();
}

function updateDraft() {
  const form = element('#filters-form', HTMLFormElement);
  const fields = new FormData(form);
  const params = new URLSearchParams();
  for (const [key, value] of fields) if (typeof value === 'string') params.append(key, value);
  params.set('q', filters.query);
  params.set('view', filters.view);
  params.set('sort', filters.sort);
  const draft = readFilters(params, preferences);
  const custom = draft.date === 'custom';
  element('.date-fields', HTMLElement).hidden = !custom;
  const invalid = custom && (!draft.from && !draft.to || draft.from && draft.to && draft.to < draft.from);
  element('#date-error', HTMLElement).textContent = invalid ? 'Укажи корректное начало или конец диапазона.' : '';
  const apply = element('#apply-filters', HTMLButtonElement);
  apply.disabled = !!invalid;
  apply.textContent = status === 'ready' ? `Показать ${countText(filterEvents(events, draft, preferences, now).length)}` : 'Показать события';
  return { draft, invalid };
}

function renderFavorites() {
  document.title = 'Избранное — Skillmarket';
  app.innerHTML = `<section class="intro compact-intro"><h1>Избранное</h1></section>
    ${status === 'loading' ? loading() : status === 'error' ? failed() : ''}`;
  if (status !== 'ready') return;
  const list = events.filter((event) => saved.has(event.slug)).sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''));
  app.insertAdjacentHTML('beforeend', list.length ? cardGrid(list, false) : emptyState('bookmark', 'Пока ничего не сохранено',
    'Нажми на закладку в карточке, чтобы вернуться к событию позже.',
    `<a class="button button-outline" href="${esc(safeReturnUrl(stored('sessionStorage', catalogKey)) ?? siteUrl(home))}">К афише${icon('right')}</a>`));
}

/** @param {string} slug */
function toggleFavorite(slug) {
  if (saved.has(slug)) {
    saved.delete(slug);
    notify('Событие удалено из избранного');
  } else {
    saved.add(slug);
    notify('Событие добавлено в избранное');
  }
  save('localStorage', favoriteKey, [...saved]);
  if (favorites) {
    renderFavorites();
    const next = app.querySelector('a');
    next?.focus();
  } else syncFavoriteButtons();
}

function syncFavoriteButtons() {
  for (const button of app.querySelectorAll('button[data-favorite]')) {
    if (!(button instanceof HTMLButtonElement) || !button.dataset.favorite) continue;
    const event = detail?.slug === button.dataset.favorite ? detail : events.find((item) => item.slug === button.dataset.favorite);
    const selected = saved.has(button.dataset.favorite);
    const label = selected ? 'Убрать из избранного' : 'В избранное';
    button.setAttribute('aria-pressed', String(selected));
    button.setAttribute('aria-label', `${label}: ${event?.title ?? ''}`);
    button.title = label;
    const text = button.querySelector('span');
    if (text) text.textContent = selected ? 'В избранном' : 'В избранное';
  }
}

async function shareEvent() {
  if (!detail) return;
  const url = location.href;
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: detail.title, url });
      return;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
    }
  }
  shareDialog.innerHTML = `<div class="dialog-header"><h2 id="share-title">Поделиться событием</h2>
    <button class="icon-button dialog-close" type="button" data-action="close-share" aria-label="Закрыть">${icon('close')}</button></div>
    <div class="dialog-content"><label class="sr-only" for="share-url">Ссылка на событие</label>
      <input id="share-url" class="share-input" type="url" readonly value="${esc(url)}" autofocus></div>
    <div class="dialog-actions"><button type="button" class="button button-primary" data-action="copy-link">Скопировать ссылку</button></div>`;
  showDialog(shareDialog);
  element('#share-url', HTMLInputElement).select();
}

async function copyEventLink() {
  const input = element('#share-url', HTMLInputElement);
  try {
    await navigator.clipboard.writeText(input.value);
    shareDialog.close();
    notify('Ссылка скопирована');
  } catch {
    input.focus();
    input.select();
  }
}

async function downloadCalendar() {
  if (!onPages || !detail?.startsAt) return;
  try {
    const { calendarFile } = await import('./calendar.mjs');
    const file = new Blob([calendarFile(detail, new Date(), demo)], { type: 'text/calendar' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${detail.slug}.ics`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    notify('Не удалось скачать файл календаря');
  }
}

/** @param {MouseEvent} event @param {HTMLAnchorElement} link */
function recordNavigation(event, link) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target === '_blank') return;
  if (link.hasAttribute('data-event-link')) {
    const scroll = window.scrollY;
    save('sessionStorage', returnKey, { href: location.pathname + location.search, scroll });
    history.replaceState({ skillmarketScroll: scroll }, '');
  }
  if (link.hasAttribute('data-return')) {
    const position = returnPosition();
    if (position && link.pathname + link.search === position.href) save('sessionStorage', restoreKey, position);
  }
}

function restoreScroll() {
  const value = fields(stored('sessionStorage', restoreKey));
  let scroll = value.href === location.pathname + location.search ? value.scroll : null;
  save('sessionStorage', restoreKey, null);
  const navigation = performance.getEntriesByType('navigation')[0];
  if (scroll === null && navigation instanceof PerformanceNavigationTiming && navigation.type === 'back_forward') {
    scroll = fields(history.state).skillmarketScroll;
  }
  if (typeof scroll === 'number' && Number.isFinite(scroll)) {
    const position = scroll;
    requestAnimationFrame(() => window.scrollTo({ top: position, behavior: 'instant' }));
  }
}

function renderDemoRegistration() {
  if (!detail) return;
  document.title = 'Демонстрация регистрации — Skillmarket';
  app.innerHTML = emptyState('external', 'Переход к регистрации', `«${detail.title}» — вымышленное событие. В рабочей афише эта кнопка открывает страницу организатора.`,
    `<a class="button button-outline" href="${siteUrl(`/demo/events/${detail.slug}`)}">${icon('left')}К событию</a>`);
}

function renderDetail() {
  if (!detail) return;
  document.title = `${detail.title} — Skillmarket`;
  const position = returnPosition();
  const back = position?.href ?? safeReturnUrl(stored('sessionStorage', catalogKey)) ?? siteUrl(home);
  app.innerHTML = detailLayout(detail, saved.has(detail.slug), now, demo, back,
    siteRoute(new URL(back, location.origin).pathname) === favoritesUrl ? 'К избранному' : 'К афише', registrationUrl);
  const form = app.querySelector('[data-registration-form]');
  if (registrationUrl && form instanceof HTMLFormElement) {
    bindRegistrationForm(form, registrationUrl, detail.slug, detail.registrationSuccessMessage ?? 'Вы зарегистрированы!');
  }
  if (location.hash === '#registration') app.querySelector('#registration')?.scrollIntoView();
  document.body.classList.add('has-booking');
}

async function loadPage() {
  const sequence = ++fetchSequence;
  status = 'loading';
  document.body.classList.remove('has-booking');
  if (catalog) renderResults();
  else if (favorites) renderFavorites();
  else app.innerHTML = loading();
  try {
    if (catalog) {
      const data = onPages ? await pageRecords() : /** @type {EventList} */ (await get(`${api}/events`));
      const time = new Date(data.now);
      const eligibility = onPages ? await import('./records.mjs') : null;
      const visible = eligibility ? data.events.filter((event) => eligibility.isUpcoming(event, time)) : data.events;
      if (sequence !== fetchSequence) return;
      events = visible;
      now = time;
      status = 'ready';
      renderResults();
      if (filtersDialog.open) {
        const { draft } = updateDraft();
        openFilters(draft);
      }
    } else if (favorites) {
      const slugs = [...saved];
      /** @type {EventList[]} */
      let batches = [];
      if (onPages) {
        if (slugs.length) batches = [await pageRecords()];
      } else {
        const requests = [];
        for (let offset = 0; offset < slugs.length; offset += 100) {
          const params = new URLSearchParams(slugs.slice(offset, offset + 100).map((slug) => ['slug', slug]));
          requests.push(/** @type {Promise<EventList>} */ (get(`${api}/favorites?${params}`)));
        }
        batches = await Promise.all(requests);
      }
      if (sequence !== fetchSequence) return;
      events = batches.flatMap((batch) => batch.events);
      now = new Date(batches[0]?.now ?? Date.now());
      status = 'ready';
      renderFavorites();
    } else if (eventRoute && (eventRoute[1] === 'events' || demo)) {
      const slug = eventRoute[2];
      let data;
      if (onPages) {
        const records = await pageRecords();
        const event = records.events.find((item) => item.slug === slug);
        if (!event) throw new HttpError(404);
        data = { event, now: records.now };
      } else data = /** @type {EventPage} */ (await get(`${api}/events/${slug}`));
      if (sequence !== fetchSequence) return;
      detail = data.event;
      now = new Date(data.now);
      status = 'ready';
      if (eventRoute[1] === 'registration') renderDemoRegistration();
      else renderDetail();
    } else notFound();
    if (catalog || favorites) restoreScroll();
  } catch (error) {
    if (sequence !== fetchSequence) return;
    status = 'error';
    if (error instanceof HttpError && error.status === 404) notFound();
    else if (catalog) renderResults();
    else if (favorites) renderFavorites();
    else app.innerHTML = failed();
  } finally {
    if (sequence === fetchSequence) app.removeAttribute('aria-busy');
  }
}

document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest('a');
  if (link instanceof HTMLAnchorElement) recordNavigation(event, link);
  const button = event.target.closest('button');
  if (!(button instanceof HTMLButtonElement)) return;

  const data = button.dataset;
  if (data.favorite) toggleFavorite(data.favorite);
  if ((data.goal || data.topic) && goalsDialog.contains(button)) {
    button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
  }
  if (catalog && data.view) {
    const personal = data.view === 'personal';
    applyFilters({ ...filters, view: personal ? 'personal' : 'all', sort: personal ? 'recommended' : 'soonest' });
  }
  if (catalog && data.date) {
    const date = filters.date === data.date ? 'any' : /** @type {Filters['date']} */ (data.date);
    applyFilters({ ...filters, date, from: '', to: '' });
  }
  if (catalog && data.removeFilter) removeFilter(data.removeFilter, data.value ?? '');

  switch (data.action) {
    case 'interests': openInterests(); break;
    case 'close-interests':
    case 'skip-interests': goalsDialog.close(); break;
    case 'save-interests': saveInterests(); break;
    case 'filters': openFilters(); break;
    case 'close-filters': filtersDialog.close(); break;
    case 'reset-draft':
      openFilters(resetFilters(true));
      element('#date-option', HTMLSelectElement).focus();
      break;
    case 'reset': applyFilters(resetFilters(false)); break;
    case 'clear-search':
      element('#search', HTMLInputElement).value = '';
      applyFilters({ ...filters, query: '' });
      element('#search', HTMLInputElement).focus();
      break;
    case 'retry': void loadPage(); break;
    case 'share': void shareEvent(); break;
    case 'close-share': shareDialog.close(); break;
    case 'copy-link': void copyEventLink(); break;
    case 'calendar': void downloadCalendar(); break;
  }
});

filtersDialog.addEventListener('input', updateDraft);
filtersDialog.addEventListener('submit', (event) => {
  event.preventDefault();
  const { draft, invalid } = updateDraft();
  if (invalid) return;
  filtersDialog.close();
  applyFilters(draft);
});

document.addEventListener('error', (event) => {
  if (event.target instanceof HTMLImageElement) event.target.hidden = true;
}, true);

window.addEventListener('storage', (event) => {
  if (event.key === favoriteKey) {
    saved = new Set(strings(stored('localStorage', favoriteKey)));
    if (favorites) void loadPage();
    else syncFavoriteButtons();
  } else if (event.key === preferenceKey && !goalsDialog.open) {
    preferences = preferencesFromStorage();
    if (catalog) {
      renderCatalogControls();
      renderResults();
    }
  }
});

window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  saved = new Set(strings(stored('localStorage', favoriteKey)));
  preferences = preferencesFromStorage();
  if (favorites) void loadPage();
  else syncFavoriteButtons();
  if (catalog) {
    renderCatalogControls();
    renderResults();
  }
});

setupNavigation();
if (catalog) {
  app.innerHTML = catalogLayout();
  const search = element('#search', HTMLInputElement);
  element('#search-form', HTMLFormElement).addEventListener('submit', (event) => event.preventDefault());
  search.addEventListener('input', () => applyFilters({ ...filters, query: search.value.trim() }));
  const sort = element('#sort', HTMLSelectElement);
  sort.addEventListener('change', () => applyFilters({ ...filters, sort: sort.value === 'recommended' ? 'recommended' : 'soonest' }));
  renderCatalogControls();
  if (!preferences.seen) openInterests();
}
void loadPage();
