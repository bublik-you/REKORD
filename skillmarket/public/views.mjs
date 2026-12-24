import { CITY, DATE_OPTIONS, FORMATS, GOALS, TOPICS, TIME_ZONE, isPast, recommendation, registrationState } from './domain.mjs';
import { onPages, siteUrl } from './site.mjs';
import { fieldLabels, nameLimit } from './registration.mjs';

/** @typedef {import('./domain.mjs').EventRecord} EventRecord */
/** @typedef {import('./domain.mjs').Interests} Interests */
/** @typedef {import('./domain.mjs').Filters} Filters */

const paths = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  pin: '<path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-14 5h2m4 0h2m-8 3h2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bookmark: '<path d="M6 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4-6 4Z"/>',
  sliders: '<path d="M4 6h7m4 0h5M4 12h3m4 0h9M4 18h10m4 0h2"/><circle cx="13" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
  sparkle: '<path d="M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10Z"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  external: '<path d="M13 5h6v6m0-6-8 8"/><path d="M10 5H7a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/>',
  left: '<path d="M20 12H4m6-6-6 6 6 6"/>',
  right: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  share: '<path d="M12 15V3m-4 4 4-4 4 4m3 5v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6"/>',
  mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M6 11a6 6 0 0 0 12 0m-6 6v4m-3 0h6"/>',
  trend: '<path d="m3 17 6-6 4 4 7-8m-5 0h5v5"/>',
  handshake: '<path d="m2 12 4-6 5 1 3-1 6 2 2 5-4 4-3 3-5-3-4-3M11 7l-4 5 2 1 4-3 5 7m-6-2 4 4"/>',
  coins: '<circle cx="9" cy="9" r="5"/><path d="M14 9a5 5 0 1 1-5 5m.5-7.5h-1v5"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 1 1 0 6m5 9v-2a6 6 0 0 0-3-5"/>',
  person: '<circle cx="12" cy="8" r="3.5"/><path d="M5 21v-1a7 7 0 0 1 14 0v1"/>',
  rocket: '<path d="M13 17c5-2 7-7 7-13-6 0-11 2-13 7l6 6ZM7 11 4 12l-1 4 6-2m4 3-1 3-4 1 2-6m-5 3-2 3"/><circle cx="15" cy="9" r="1"/>',
  ticket: '<path d="M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4V6Zm11 2v2m0 4v2"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  building: '<path d="M4 21h16M6 21V5l6-2 6 2v16M9 8h1m4 0h1m-6 4h1m4 0h1m-6 4h1m4 0h1"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
};

/** @param {keyof typeof paths} name */
export function icon(name) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}

/** @param {string | number | null | undefined} value */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character] ?? character));
}

/** @param {string} value */
function capitalized(value) {
  return value.slice(0, 1).toLocaleUpperCase('ru') + value.slice(1);
}

/** @param {string} value */
function lowerTopic(value) {
  return value.replace(/^./u, (character) => character.toLocaleLowerCase('ru')).replace(/^it\b/, 'IT');
}

const dateShort = new Intl.DateTimeFormat('ru-RU', { timeZone: TIME_ZONE, weekday: 'short', day: 'numeric', month: 'long' });
const dateFull = new Intl.DateTimeFormat('ru-RU', { timeZone: TIME_ZONE, day: 'numeric', month: 'long', year: 'numeric' });
const timeFull = new Intl.DateTimeFormat('ru-RU', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit' });
const plural = new Intl.PluralRules('ru');
const missing = 'Организатор не указал';

/** @param {string | null} value */
export function dateText(value) {
  return value ? dateFull.format(new Date(value.length === 10 ? `${value}T12:00:00+07:00` : value)) : missing;
}

/** @param {string | null} value */
function timeText(value) {
  return value ? timeFull.format(new Date(value)) : missing;
}

/** @param {number} count */
export function countText(count) {
  const form = plural.select(count);
  return `${count.toLocaleString('ru-RU')} ${form === 'one' ? 'событие' : form === 'few' ? 'события' : 'событий'}`;
}

/** @param {EventRecord} event */
function duration(event) {
  if (!event.startsAt || !event.endsAt) return missing;
  const minutes = Math.round((Date.parse(event.endsAt) - Date.parse(event.startsAt)) / 60_000);
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return [hours ? `${hours} ч` : '', remainder || !hours ? `${remainder} мин` : ''].filter(Boolean).join(' ');
}

/** @param {EventRecord} event @param {Date} now */
function statusLabel(event, now) {
  if (event.eventStatus === 'cancelled') return 'Событие отменено';
  if (event.eventStatus === 'postponed') return 'Событие перенесено';
  if (isPast(event, now)) return event.endsAt ? 'Событие завершилось' : 'Дата начала прошла';
  if (registrationState(event, now) === 'closed') return 'Регистрация закрыта';
  return null;
}

/** @param {EventRecord} event */
function registrationRequired(event) {
  return event.registrationStatus === 'open' || event.registrationStatus === 'closed' ||
    (event.registrationStatus !== 'not_required' && !!event.registrationUrl);
}

/** @param {EventRecord} event @param {boolean} detail */
function cover(event, detail = false) {
  const tone = event.format === 'platform-game' ? 2 : [...event.slug].reduce((sum, character) => sum + character.charCodeAt(0), 0) % 5;
  return `<div class="event-cover tone-${tone}${detail ? ' detail-cover' : ''}">
    <div class="cover-type" aria-hidden="true">
      <span class="cover-organizer">${event.organizerLogo ? `<img alt="" src="${esc(event.organizerLogo)}" loading="lazy">` : ''}${esc(event.organizer)}</span>
      <span class="cover-title">${esc(event.title)}</span>
    </div>
    ${event.coverImage ? `<img class="cover-photo" src="${esc(event.coverImage)}" alt="Обложка события «${esc(event.title)}»"${detail ? '' : ' loading="lazy"'}>` : ''}
  </div>`;
}

/** @param {EventRecord} event @param {boolean} saved @param {boolean} detail */
function favoriteButton(event, saved, detail = false) {
  const action = saved ? 'Убрать из избранного' : 'В избранное';
  return `<button class="${detail ? 'button button-outline' : 'card-bookmark icon-button'} bookmark-button" type="button"
    data-favorite="${esc(event.slug)}" aria-pressed="${saved}" aria-label="${action}: ${esc(event.title)}" title="${action}">
    ${icon('bookmark')}${detail ? `<span>${saved ? 'В избранном' : 'В избранное'}</span>` : ''}
  </button>`;
}

/** @param {EventRecord} event @param {string} base @param {boolean} saved @param {Date} now @param {Interests} interests @param {boolean} personalized */
export function card(event, base, saved, now, interests, personalized) {
  const reason = personalized ? recommendation(event, interests) : null;
  const tags = (event.topics ?? []).slice(0, 2).map((topic) => TOPICS[topic]);
  if (!tags.length && event.goals?.length) tags.push(GOALS[event.goals[0]].short);
  const day = event.startsAt ? capitalized(dateShort.format(new Date(event.startsAt))) : 'Дата уточняется';
  const status = statusLabel(event, now);
  return `<article class="event-card">
    <a class="event-card-link" data-event-link href="${siteUrl(`${base}/events/${event.slug}`)}" aria-labelledby="event-${esc(event.slug)}">
      <div class="card-media">${cover(event)}<span class="free-badge">${event.accessConditions?.openToPublic === false ? 'Бесплатно при соблюдении условий' : registrationRequired(event) ? 'Бесплатно по регистрации' : 'Бесплатно'}</span></div>
      <div class="card-body">
        <div class="event-date"><span>${icon('calendar')}${esc(day)}</span>${event.startsAt ? `<span class="date-separator">·</span><time datetime="${event.startsAt}">${timeText(event.startsAt)}</time>` : ''}</div>
        <h2 id="event-${esc(event.slug)}">${esc(event.title)}</h2>
        <div class="event-organizer">${esc(event.organizer)}</div>
        <p class="card-description">${esc(event.shortDescription ?? event.description)}</p>
        <div class="card-location">${icon('pin')}<span>${esc([event.format ? FORMATS[event.format] : null, event.venue ?? event.address ?? event.city].filter(Boolean).join(' · '))}</span></div>
        ${tags.length ? `<div class="tags">${tags.map((tag) => `<span class="tag">${esc(tag)}</span>`).join('')}</div>` : ''}
        ${status ? `<p class="card-status">${esc(status)}</p>` : ''}
        ${reason ? `<p class="card-reason">${icon('sparkle')}${esc(reason)}</p>` : ''}
      </div>
    </a>
    ${favoriteButton(event, saved)}
  </article>`;
}

/** @param {keyof typeof paths} symbol @param {string} title @param {string} text @param {string} action */
export function emptyState(symbol, title, text, action = '') {
  return `<section class="empty-state">
    <span class="state-icon">${icon(symbol)}</span>
    <h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}${action}
  </section>`;
}

export function catalogLayout() {
  return `<section class="intro">
    <h1>Бесплатные бизнес-события <span>Новосибирска</span></h1>
    <p>Учись, знакомься и находи возможности для своего дела</p>
  </section>
  <div class="catalog-controls">
    <form class="search-box" id="search-form" role="search">
      ${icon('search')}<label class="sr-only" for="search">Поиск по названию, теме, организатору или спикеру</label>
      <input id="search" name="q" type="search" maxlength="200" autocomplete="off" placeholder="Событие, тема или спикер">
      <button class="icon-button search-clear" data-action="clear-search" type="button" aria-label="Очистить поиск" hidden>${icon('close')}</button>
    </form>
    <div class="quick-filters" aria-label="Быстрые фильтры">
      <span class="filter-chip free-chip">${icon('ticket')} Бесплатно · 0 ₽</span>
      <button type="button" class="filter-chip" data-date="today" aria-pressed="false">Сегодня</button>
      <button type="button" class="filter-chip" data-date="weekend" aria-pressed="false">Выходные</button>
      <button type="button" class="filter-chip" data-date="week" aria-pressed="false">7 дней</button>
      <button type="button" class="filter-chip more-filters" data-action="filters">${icon('sliders')} Фильтры <span id="filter-count" hidden></span></button>
    </div>
    <div class="interest-summary" id="interest-summary"></div>
  </div>
  <div class="results-toolbar">
    <div class="view-switch" role="group" aria-label="Вид афиши">
      <button type="button" data-view="personal" aria-pressed="false">${icon('sparkle')} Для тебя</button>
      <button type="button" data-view="all" aria-pressed="false">Все события</button>
    </div>
    <div class="result-meta">
      <span id="result-count" class="result-count" aria-live="polite"></span>
      <label class="sort-control"><span class="sr-only">Сортировка</span>
        <select id="sort"><option value="recommended">Рекомендованные</option><option value="soonest">Ближайшие</option></select>${icon('chevron')}
      </label>
    </div>
  </div>
  <div class="selected-filters" id="selected-filters"></div>
  <div id="results" aria-busy="true"></div>`;
}

/** @param {Interests} interests @param {boolean} first */
export function interestDialog(interests, first) {
  return `<div class="dialog-header">
    <div><h2 id="interests-title">Для чего ты ищешь мероприятия?</h2>
      <p>Выбери цели — подберём встречи, которые помогут двигаться дальше</p></div>
    <button class="icon-button dialog-close" type="button" data-action="close-interests" aria-label="Закрыть" autofocus>${icon('close')}</button>
  </div>
  <div class="dialog-content">
    <div class="goal-grid" role="group" aria-label="Цели посещения">
      ${Object.entries(GOALS).map(([key, value]) => `<button class="goal-option" type="button" data-goal="${key}"
        aria-pressed="${interests.goals.some((goal) => goal === key)}"><span class="goal-icon">${icon(/** @type {keyof typeof paths} */ (value.icon))}</span>
        <span>${esc(value.label)}</span><span class="goal-check">${icon('check')}</span></button>`).join('')}
    </div>
    <h3 class="dialog-subtitle">Темы <span>по желанию</span></h3>
    <div class="topic-options" role="group" aria-label="Темы">
      ${Object.entries(TOPICS).map(([key, value]) => `<button class="filter-chip" type="button" data-topic="${key}"
        aria-pressed="${interests.topics.some((topic) => topic === key)}">${esc(value)}</button>`).join('')}
    </div>
  </div>
  <div class="dialog-actions">
    ${first ? '<button class="button button-quiet" type="button" data-action="skip-interests">Пока пропустить</button>' : ''}
    <button class="button button-primary" type="button" data-action="save-interests">Показать рекомендации</button>
  </div>`;
}

/** @param {string} name @param {string} title @param {Array<[string, string]>} choices @param {string[]} selected */
function filterChoices(name, title, choices, selected) {
  if (!choices.length) return '';
  return `<fieldset class="filter-group"><legend>${title}</legend><div class="check-options">
    ${choices.map(([value, label]) => `<label class="check-option"><input type="checkbox" name="${name}" value="${esc(value)}"
      ${selected.includes(value) ? 'checked' : ''}><span>${esc(label)}</span></label>`).join('')}
  </div></fieldset>`;
}

/** @param {Filters} filters @param {string[]} organizers */
export function filterDialog(filters, organizers) {
  return `<div class="dialog-header"><h2 id="filters-title">Фильтры</h2>
    <button class="icon-button dialog-close" type="button" data-action="close-filters" aria-label="Закрыть" autofocus>${icon('close')}</button>
  </div>
  <form id="filters-form" class="filter-form">
    <div class="dialog-content">
      <div class="filter-fields">
        <div class="filter-field"><label for="date-option">Дата</label><select name="date" id="date-option">${Object.entries(DATE_OPTIONS).map(([value, label]) =>
          `<option value="${value}"${filters.date === value ? ' selected' : ''}>${label}</option>`).join('')}</select></div>
        <div class="filter-field"><label for="filter-city">Город</label><select id="filter-city" name="city"><option>${CITY}</option></select></div>
      </div>
      <div class="filter-fields date-fields" ${filters.date !== 'custom' ? 'hidden' : ''}>
        <label>С<input name="from" type="date" value="${esc(filters.from)}"></label>
        <label>По<input name="to" type="date" value="${esc(filters.to)}"></label>
        <p class="field-error" id="date-error" aria-live="polite"></p>
      </div>
      <div class="filter-group"><span class="filter-label">Цена</span><span class="filter-chip free-chip">${icon('ticket')} Бесплатно · 0 ₽</span></div>
      ${filterChoices('goal', 'Цель посещения', Object.entries(GOALS).map(([key, goal]) => [key, goal.short]), filters.goals)}
      ${filterChoices('topic', 'Тема', Object.entries(TOPICS), filters.topics)}
      ${filterChoices('format', 'Формат', Object.entries(FORMATS), filters.formats)}
      ${filterChoices('organizer', 'Организатор', organizers.map((name) => [name, name]), filters.organizers)}
      <label class="registration-toggle"><input name="registration" type="checkbox" value="open" ${filters.registrationOpen ? 'checked' : ''}>
        Только открытая регистрация</label>
    </div>
    <div class="dialog-actions">
      <button class="button button-quiet" type="button" data-action="reset-draft">Сбросить</button>
      <button class="button button-primary" id="apply-filters" type="submit">Показать события</button>
    </div>
  </form>`;
}

/** @param {string} label @param {string | number | null} value */
function datum(label, value) {
  return `<div><dt>${label}</dt><dd>${esc(value ?? missing)}</dd></div>`;
}

/** @param {string} href @param {string} label @param {string} classes */
function externalLink(href, label, classes = 'text-link') {
  return `<a class="${classes}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${label}${icon('external')}</a>`;
}

/** @param {EventRecord} event @param {Date} now @param {boolean} demo */
function registrationAction(event, now, demo) {
  const status = registrationState(event, now);
  if (event.eventStatus !== 'scheduled' || isPast(event, now)) {
    return `<span class="button button-unavailable">${esc(statusLabel(event, now))}</span>`;
  }
  if (status === 'open' && event.registrationUrl) {
    if (!demo && event.registrationMode === 'google-form') {
      return `<a class="button button-primary" href="#registration">Зарегистрироваться${icon('right')}</a>`;
    }
    return demo ? `<a class="button button-primary" href="${siteUrl(`/demo/registration/${event.slug}`)}">Зарегистрироваться${icon('right')}</a>` :
      externalLink(event.registrationUrl, 'Зарегистрироваться', 'button button-primary');
  }
  if (status === 'not_required') return '<span class="button button-unavailable">Вход свободный</span>';
  if (status === null && event.registrationUrl) return externalLink(event.registrationUrl, 'Проверить регистрацию', 'button button-primary');
  return `<span class="button button-unavailable">${status === 'closed' ? 'Регистрация закрыта' : 'Запись не подтверждена'}</span>`;
}

/** @param {EventRecord} event @param {Date} now @param {string | null} endpoint */
function registrationSection(event, now, endpoint) {
  const title = '<h2 id="registration-title">Регистрация на мероприятие</h2>';
  const section = '<section class="detail-section registration-panel" id="registration" aria-labelledby="registration-title" tabindex="-1">';
  const limited = event.capacity !== null;
  if (registrationState(event, now) !== 'open' || !event.registrationUrl) {
    return `${section}${title}<p class="muted">Регистрация закрыта.</p></section>`;
  }
  if (!endpoint) {
    return `${section}${title}
      <p class="muted registration-note">${limited ? 'Текущее число свободных мест пока недоступно. Запись проходит через Google Форму.' : 'Для записи заполните опубликованную Google Форму организатора.'}</p>
      ${externalLink(event.registrationUrl, 'Открыть Google Форму', 'button button-primary')}
    </section>`;
  }
  return `${section}${title}
    ${limited ? '<p class="registration-availability" data-registration-availability role="status">Проверяем свободные места…</p>' : ''}
    <p class="muted registration-note">Ответы сохраняются в Google Форме организатора.</p>
    <form class="registration-form" data-registration-form method="post" novalidate>
      ${Object.entries(fieldLabels).map(([name, label]) => {
        const attrs = name === 'age'
          ? 'type="number" min="1" step="1" inputmode="numeric"'
          : `type="text" maxlength="${nameLimit}" autocomplete="${name === 'firstName' ? 'given-name' : 'family-name'}"`;
        return `<div class="registration-field">
          <label for="register-${name}">${label}</label>
          <input id="register-${name}" name="${name}" ${attrs} required aria-describedby="register-${name}-error">
          <span id="register-${name}-error" class="field-error" data-field-error="${name}" hidden></span>
        </div>`;
      }).join('')}
      <button class="button button-primary registration-submit" type="submit"${limited ? ' disabled' : ''}>Зарегистрироваться</button>
    </form>
    <p class="registration-result" data-registration-result role="status" tabindex="-1" hidden></p>
    ${limited ? '' : externalLink(event.registrationUrl, 'Открыть в Google Форме', 'text-link registration-fallback')}
  </section>`;
}

/** @param {EventRecord} event @param {boolean} demo */
function organizerContacts(event, demo) {
  const contacts = demo ? null : event.contacts;
  if (!contacts || !contacts.email && !contacts.phone && !contacts.url) return `<p class="muted">${missing}</p>`;
  const phone = contacts.phone?.replace(/[^+\d]/g, '') ?? '';
  return `<div class="contact-list">
    ${contacts.email ? `<a class="text-link" href="mailto:${esc(encodeURIComponent(contacts.email))}">${esc(contacts.email)}</a>` : ''}
    ${contacts.phone ? /^\+?\d{5,18}$/.test(phone) ? `<a class="text-link" href="tel:${phone}">${esc(contacts.phone)}</a>` : `<span>${esc(contacts.phone)}</span>` : ''}
    ${contacts.url ? externalLink(contacts.url, 'Контакты на сайте') : ''}
  </div>`;
}

/** @param {EventRecord} event @param {boolean} demo */
function locationSection(event, demo) {
  const route = event.address && !demo ? new URL('https://yandex.ru/maps/') : null;
  route?.searchParams.set('mode', 'routes');
  const address = event.city && !event.address?.startsWith(event.city) ? `${event.city}, ${event.address}` : event.address;
  if (route && address) route.searchParams.set('rtext', `~${address}`);
  return `<section class="detail-section" aria-labelledby="venue-title">
    <h2 id="venue-title">${icon('pin')} Где пройдёт</h2>
    <dl class="facts">${datum('Площадка', event.venue)}${datum('Адрес', event.address)}
      ${event.floor ? datum('Этаж', event.floor) : ''}${event.hall ? datum('Зал', event.hall) : ''}
    </dl>${route ? externalLink(route.href, 'Построить маршрут') : ''}
  </section>`;
}

/** @param {EventRecord} event @param {boolean} saved @param {Date} now @param {boolean} demo @param {string} backUrl @param {string} backLabel @param {string | null} endpoint */
export function detailLayout(event, saved, now, demo, backUrl, backLabel, endpoint) {
  const registration = registrationState(event, now);
  const inPage = !demo && event.registrationMode === 'google-form';
  const directFormSource = inPage && !!endpoint && event.capacity !== null && event.sourceUrl === event.registrationUrl;
  const status = statusLabel(event, now);
  const action = registrationAction(event, now, demo);
  const tags = (event.topics ?? []).map((topic) => `<span class="tag">${esc(TOPICS[topic])}</span>`).join('');
  const availableCalendar = event.startsAt && event.eventStatus === 'scheduled' && !isPast(event, now);
  const calendarAction = onPages
    ? `<button class="button button-outline" type="button" data-action="calendar">${icon('calendar')}Добавить в календарь</button>`
    : `<a class="button button-outline" href="/api/${demo ? 'demo/' : ''}events/${event.slug}/calendar.ics" download>${icon('calendar')}Добавить в календарь</a>`;
  const assistance = registration === 'open' ? demo ? 'Демонстрация перехода к записи' : inPage ? 'По предварительной регистрации' : 'Регистрация на сайте организатора' :
    registration === 'not_required' ? 'Предварительная регистрация не требуется' : registration === 'closed' ? '' : 'Условия регистрации уточняются';
  const how = event.eventStatus !== 'scheduled' || isPast(event, now) ? status : registration === 'open' ?
    'Нужна предварительная регистрация' : registration === 'not_required' ? 'Регистрация не требуется' : status;
  /** @type {Array<[string, number | null]>} */
  const seats = [['Вместимость', event.capacity], ['Зарегистрировано', event.registeredCount], ['Свободных мест', event.remainingSeats]];
  const seatRows = seats.filter(([, count]) => !inPage || count !== null).map(([label, count]) => datum(label, count)).join('');
  return `<a class="back-link" href="${esc(backUrl)}" data-return>${icon('left')}${esc(backLabel)}</a>
    <article class="event-detail">
      ${cover(event, true)}
      <div class="detail-layout">
        <div class="detail-heading">
          <div class="detail-kicker">${event.format ? esc(FORMATS[event.format]) : ''}<span>${esc(event.city)}</span></div>
          <h1>${esc(event.title)}</h1>
          <p class="detail-organizer">${event.organizerLogo ? `<img src="${esc(event.organizerLogo)}" alt="">` : ''}${esc(event.organizer)}</p>
          ${tags ? `<div class="tags">${tags}</div>` : ''}
          ${status ? `<div class="event-notice" role="status">${icon('info')}${esc(status)}${event.eventStatus === 'postponed' ? '. Новая дата уточняется.' : ''}</div>` : ''}
        </div>
        <aside class="event-aside" aria-label="Участие в событии">
          <div class="booking-card">
            <div class="price">0 ₽ <span>— ${event.accessConditions?.openToPublic === false ? 'при соблюдении условий' : 'бесплатно'}</span></div>
            <div class="desktop-booking">${action}</div>
            ${assistance ? `<p class="booking-note">${esc(assistance)}</p>` : ''}
            <div class="detail-actions">
              ${favoriteButton(event, saved, true)}
              <button type="button" class="button button-outline" data-action="share">${icon('share')}Поделиться</button>
              ${availableCalendar ? calendarAction : ''}
            </div>
            ${seatRows ? `<dl class="seat-facts">${seatRows}</dl>` : ''}
          </div>
        </aside>
        <div class="detail-main">
          <section class="detail-section" aria-labelledby="when-title">
            <h2 id="when-title">${icon('calendar')} ${event.eventStatus === 'scheduled' ? 'Когда' : 'Когда планировалось'}</h2>
            <dl class="facts">
              ${datum('Дата начала', dateText(event.startsAt))}${!inPage || event.endsAt ? datum('Дата окончания', dateText(event.endsAt)) : ''}
              ${datum('Начало', timeText(event.startsAt))}${!inPage || event.endsAt ? datum('Завершение', timeText(event.endsAt)) : ''}
              ${!inPage || event.endsAt ? datum('Продолжительность', duration(event)) : ''}${datum('Часовой пояс', 'Новосибирск (UTC+7)')}
            </dl>
          </section>
          ${locationSection(event, demo)}
          <section class="detail-section">
            <h2>О событии</h2><p class="multiline">${esc(event.description ?? event.shortDescription ?? missing)}</p>
            ${!inPage || event.audience ? `<h3>Для кого</h3><p class="multiline">${esc(event.audience ?? missing)}</p>` : ''}
            <h3>Что получит участник</h3>
            ${event.benefits?.length ? `<ul class="benefits">${event.benefits.map((benefit) => `<li>${esc(benefit)}</li>`).join('')}</ul>` :
              `<p class="multiline">${esc(event.shortDescription ?? missing)}</p>`}
          </section>
          <section class="detail-section">
            <h2>${event.format === 'platform-game' ? 'Что будет на встрече' : 'Программа'}</h2>
            ${event.program?.length ? `<ol class="program">${event.program.map((item, index) => `<li>
              <span class="${item.time ? 'program-time' : 'program-order'}" ${item.time ? '' : 'aria-hidden="true"'}>${item.time ? timeText(item.time) : index + 1}</span>
              <div><strong>${esc(item.title)}</strong>${item.description ? `<p class="multiline">${esc(item.description)}</p>` : ''}</div></li>`).join('')}</ol>` :
              '<p class="muted">Программа пока не опубликована.</p>'}
          </section>
          <section class="detail-section">
            <h2>${event.speakers?.length === 1 ? 'Спикер' : 'Спикеры'}</h2>
            ${event.speakers?.length ? `<ul class="speaker-list">${event.speakers.map((speaker) => `<li>
                ${speaker.photo ? `<img class="speaker-photo" src="${esc(speaker.photo)}" alt="" loading="lazy">` :
                  `<span class="speaker-placeholder" aria-hidden="true">${icon('person')}</span>`}
                <div><h3>${esc(speaker.name)}</h3>
                  ${speaker.role || speaker.company ? `<p class="muted">${esc([speaker.role, speaker.company].filter(Boolean).join(' · '))}</p>` : ''}
                  ${speaker.topic ? `<p><strong>${esc(speaker.topic)}</strong></p>` : ''}
                  ${speaker.bio ? `<p class="multiline">${esc(speaker.bio)}</p>` : ''}</div>
              </li>`).join('')}</ul>` : '<p class="muted">Организатор пока не опубликовал список спикеров.</p>'}
          </section>
          ${inPage ? registrationSection(event, now, endpoint) : ''}
          <section class="detail-section">
            <h2>Условия посещения</h2>
            <p class="multiline">${esc(event.accessConditions?.summary ?? 'Участие бесплатное, вход открыт всем желающим.')}</p>
            <dl class="facts">
              ${datum('Регистрация', how)}${!inPage || event.registrationDeadline ? datum('Срок записи', event.registrationDeadline ? `${dateText(event.registrationDeadline)}, ${timeText(event.registrationDeadline)}` : null) : ''}
              ${!inPage || event.accessConditions?.restrictions ? datum('Ограничения и требования', event.accessConditions?.restrictions ?? null) : ''}
            </dl>
          </section>
          <section class="detail-section">
            <h2>${inPage && !event.contacts ? 'Источник' : 'Контакты и источник'}</h2>
            ${!inPage || event.contacts ? organizerContacts(event, demo) : ''}
            ${demo ? '<p class="muted">Это вымышленное событие для демонстрации интерфейса.</p>' :
              `${event.sourceUrl && !directFormSource ? externalLink(event.sourceUrl, 'Официальный источник') : ''}
               <p class="muted">Информация проверена ${esc(dateText(event.verifiedAt))}</p>`}
          </section>
        </div>
      </div>
      <div class="mobile-booking">
        <div class="mobile-price"><strong>0 ₽</strong><span>Бесплатно</span></div>
        <div class="mobile-booking-action">${action}
          ${registration === 'open' && assistance ? `<span>${esc(assistance)}</span>` : ''}
        </div>
      </div>
    </article>`;
}

/** @param {Interests} interests */
export function interestLabels(interests) {
  return [...interests.goals.map((goal) => GOALS[goal].short), ...interests.topics.map((topic) => lowerTopic(TOPICS[topic]))];
}
