export const TIME_ZONE = 'Asia/Novosibirsk';
export const CITY = 'Новосибирск';

export const GOALS = {
  learn: { label: 'Послушать спикеров и узнать новое', short: 'Узнать новое', reason: 'Лекции и выступления спикеров', icon: 'mic' },
  skills: { label: 'Развить навыки для бизнеса', short: 'Развить навыки', reason: 'Поможет развить навыки для бизнеса', icon: 'trend' },
  partners: { label: 'Найти партнёров и полезные знакомства', short: 'Найти партнёров', reason: 'Подходит для поиска партнёров', icon: 'handshake' },
  investors: { label: 'Найти инвесторов или спонсоров', short: 'Найти инвесторов', reason: 'В программе есть встреча с инвесторами', icon: 'coins' },
  team: { label: 'Найти команду для проекта', short: 'Найти команду', reason: 'В программе есть знакомство с командами', icon: 'users' },
  launch: { label: 'Запустить собственное дело', short: 'Запустить дело', reason: 'Для запуска собственного дела', icon: 'rocket' },
};

export const TOPICS = {
  business: 'Предпринимательство',
  networking: 'Нетворкинг',
  teamwork: 'Командная работа',
  marketing: 'Маркетинг',
  sales: 'Продажи',
  finance: 'Финансы',
  management: 'Управление',
  technology: 'IT и искусственный интеллект',
  creative: 'Креативные индустрии',
};

export const FORMATS = {
  lecture: 'Лекция',
  workshop: 'Мастер-класс',
  training: 'Тренинг',
  conference: 'Конференция',
  forum: 'Форум',
  meetup: 'Открытая встреча',
  networking: 'Нетворкинг',
  pitch: 'Питч-сессия',
  'platform-game': 'Знакомство с платформой и бизнес-игра',
};

export const DATE_OPTIONS = {
  any: 'Любая дата',
  today: 'Сегодня',
  tomorrow: 'Завтра',
  weekend: 'Выходные',
  week: 'Ближайшие 7 дней',
  month: 'Ближайший месяц',
  custom: 'Произвольный диапазон',
};

/** @typedef {keyof typeof GOALS} Goal */
/** @typedef {keyof typeof TOPICS} Topic */
/** @typedef {keyof typeof FORMATS} Format */
/** @typedef {keyof typeof DATE_OPTIONS} DateOption */
/** @typedef {'scheduled' | 'postponed' | 'cancelled'} EventStatus */
/** @typedef {'open' | 'closed' | 'not_required'} RegistrationStatus */
/** @typedef {'pending' | 'published' | 'rejected'} ReviewStatus */
/** @typedef {'in-person' | 'hybrid' | 'online'} AttendanceMode */
/** @typedef {{ name: string, role: string | null, company: string | null, topic: string | null, bio: string | null, photo: string | null }} Speaker */
/** @typedef {{ title: string, time: string | null, description: string | null }} ProgramItem */
/** @typedef {{ email: string | null, phone: string | null, url: string | null }} Contacts */
/** @typedef {{
 *   summary: string | null,
 *   restrictions: string | null,
 *   freeAttendance: boolean | null,
 *   openToPublic: boolean | null,
 *   noPurchaseOrMembership: boolean | null,
 *   noEligibilityOrSelection: boolean | null,
 *   onsiteInCity: boolean | null,
 *   evidence: string | null
 * }} AccessConditions */
/** @typedef {{
 *   id: string, slug: string, title: string, description: string | null, shortDescription: string | null,
 *   organizer: string | null, organizerLogo: string | null, coverImage: string | null, speakers: Speaker[] | null,
 *   startsAt: string | null, endsAt: string | null, timezone: string | null, city: string | null,
 *   venue: string | null, address: string | null, floor: string | null, hall: string | null,
 *   price: number | null, currency: string | null, accessConditions: AccessConditions | null,
 *   registrationUrl: string | null, registrationStatus: RegistrationStatus | null, registrationDeadline: string | null,
 *   registrationMode: 'google-form' | null, registrationSuccessMessage: string | null,
 *   capacity: number | null, registeredCount: number | null, remainingSeats: number | null,
 *   format: Format | null, attendanceMode: AttendanceMode | null, topics: Topic[] | null, goals: Goal[] | null,
 *   audience: string | null, benefits: string[] | null, program: ProgramItem[] | null,
 *   contacts: Contacts | null, sourceUrl: string | null, verifiedAt: string | null,
 *   eventStatus: EventStatus | null, reviewStatus: ReviewStatus
 * }} EventRecord */
/** @typedef {{ goals: Goal[], topics: Topic[] }} Interests */
/** @typedef {{ start: string, end: string }} DayRange */
/** @typedef {{
 *   query: string, date: DateOption, from: string, to: string, goals: Goal[], topics: Topic[], formats: Format[],
 *   organizers: string[], registrationOpen: boolean, sort: 'recommended' | 'soonest', view: 'personal' | 'all'
 * }} Filters */

const calendarDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});

/** @param {Date | string} date */
export function localDay(date) {
  return calendarDate.format(new Date(date));
}

/** @param {string} day */
export function isDay(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const parsed = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

/** @param {string} day */
function utcDay(day) {
  return new Date(`${day}T00:00:00Z`);
}

/** @param {string} day @param {number} count */
export function addDays(day, count) {
  const date = utcDay(day);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** @param {string} day @param {number} count */
export function addMonths(day, count) {
  const date = utcDay(day);
  const dayNumber = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + count);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(dayNumber, lastDay));
  return date.toISOString().slice(0, 10);
}

/** @param {Date} now @returns {DayRange} */
export function catalogWindow(now) {
  const start = localDay(now);
  return { start, end: addMonths(start, 3) };
}

/** @param {Filters} filters @param {Date} now @returns {DayRange | null} */
export function dateRange(filters, now) {
  const today = localDay(now);
  switch (filters.date) {
    case 'today': return { start: today, end: addDays(today, 1) };
    case 'tomorrow': return { start: addDays(today, 1), end: addDays(today, 2) };
    case 'week': return { start: today, end: addDays(today, 7) };
    case 'month': return { start: today, end: addMonths(today, 1) };
    case 'weekend': {
      const weekday = utcDay(today).getUTCDay();
      const start = addDays(today, (6 - weekday) % 7);
      return weekday === 0 ? { start: today, end: addDays(today, 1) } : { start, end: addDays(start, 2) };
    }
    case 'custom': return { start: filters.from || today, end: filters.to ? addDays(filters.to, 1) : catalogWindow(now).end };
    default: return null;
  }
}

/** @param {EventRecord} event @param {DayRange} range */
export function overlapsDays(event, range) {
  if (!event.startsAt || range.start >= range.end) return false;
  const start = localDay(event.startsAt);
  const endTime = event.endsAt ? new Date(new Date(event.endsAt).getTime() - 1) : new Date(event.startsAt);
  return start < range.end && localDay(endTime) >= range.start;
}

/** @param {EventRecord} event @param {Date} now */
export function isPast(event, now) {
  const end = event.endsAt ?? event.startsAt;
  return !!end && new Date(end) <= now;
}

/** @param {EventRecord} event @param {Date} now */
export function registrationState(event, now) {
  if (event.eventStatus !== 'scheduled' || isPast(event, now)) return 'closed';
  if (event.registrationDeadline && new Date(event.registrationDeadline) <= now) return 'closed';
  if (event.registrationStatus === 'open' && !event.registrationUrl) return null;
  return event.registrationStatus;
}

/** @param {string} text */
export function searchText(text) {
  return text.toLocaleLowerCase('ru').replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** @param {EventRecord} event @param {Interests} interests */
export function interestScore(event, interests) {
  return interests.goals.filter((goal) => event.goals?.includes(goal)).length +
    interests.topics.filter((topic) => event.topics?.includes(topic)).length;
}

/** @param {EventRecord} event @param {Interests} interests */
export function recommendation(event, interests) {
  const topic = interests.topics.find((item) => event.topics?.includes(item));
  if (topic) return `По твоему интересу: ${TOPICS[topic].toLocaleLowerCase('ru')}`;
  const goal = interests.goals.find((item) => event.goals?.includes(item));
  return goal ? GOALS[goal].reason : null;
}

/** @param {URLSearchParams} params @param {Interests} interests @returns {Filters} */
export function readFilters(params, interests) {
  const date = params.get('date') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const view = params.get('view');
  const sort = params.get('sort');
  const personal = view === 'personal' || (view !== 'all' && !!(interests.goals.length || interests.topics.length));
  return {
    query: (params.get('q') ?? '').trim().slice(0, 200),
    date: Object.hasOwn(DATE_OPTIONS, date) ? /** @type {DateOption} */ (date) : 'any',
    from: isDay(from) ? from : '',
    to: isDay(to) ? to : '',
    goals: selectedKeys(GOALS, params.getAll('goal')),
    topics: selectedKeys(TOPICS, params.getAll('topic')),
    formats: selectedKeys(FORMATS, params.getAll('format')),
    organizers: unique(params.getAll('organizer')).slice(0, 50),
    registrationOpen: params.get('registration') === 'open',
    sort: sort === 'recommended' || sort === 'soonest' ? sort : personal ? 'recommended' : 'soonest',
    view: personal ? 'personal' : 'all',
  };
}

/** @param {string[]} strings */
function unique(strings) {
  return [...new Set(strings)];
}

/** @template {string} Key @param {Record<Key, unknown>} options @param {string[]} values @returns {Key[]} */
function selectedKeys(options, values) {
  return /** @type {Key[]} */ (unique(values).filter((value) => Object.hasOwn(options, value)));
}

/** @param {Filters} filters */
export function writeFilters(filters) {
  const params = new URLSearchParams();
  if (filters.query) params.set('q', filters.query);
  if (filters.date !== 'any') params.set('date', filters.date);
  if (filters.date === 'custom' && filters.from) params.set('from', filters.from);
  if (filters.date === 'custom' && filters.to) params.set('to', filters.to);
  filters.goals.forEach((value) => params.append('goal', value));
  filters.topics.forEach((value) => params.append('topic', value));
  filters.formats.forEach((value) => params.append('format', value));
  filters.organizers.forEach((value) => params.append('organizer', value));
  if (filters.registrationOpen) params.set('registration', 'open');
  params.set('view', filters.view);
  params.set('sort', filters.sort);
  return params;
}

/** @param {EventRecord[]} events @param {Filters} filters @param {Interests} interests @param {Date} now */
export function filterEvents(events, filters, interests, now) {
  const range = dateRange(filters, now);
  const terms = searchText(filters.query).split(' ').filter(Boolean);
  const requireMatch = filters.view === 'personal' && !!(interests.goals.length || interests.topics.length);

  return events.flatMap((event) => {
    if (range && !overlapsDays(event, range)) return [];
    if (filters.goals.length && !filters.goals.some((goal) => event.goals?.includes(goal))) return [];
    if (filters.topics.length && !filters.topics.some((topic) => event.topics?.includes(topic))) return [];
    if (filters.formats.length && (!event.format || !filters.formats.includes(event.format))) return [];
    if (filters.organizers.length && (!event.organizer || !filters.organizers.includes(event.organizer))) return [];
    if (filters.registrationOpen && registrationState(event, now) !== 'open') return [];
    const searchable = searchText([event.title, event.organizer, ...(event.topics ?? []).map((topic) => TOPICS[topic]),
      ...(event.speakers ?? []).map((speaker) => speaker.name)].filter(Boolean).join(' '));
    if (!terms.every((term) => searchable.includes(term))) return [];

    const score = interestScore(event, interests);
    return requireMatch && score === 0 ? [] : [{ event, score }];
  }).sort((a, b) => {
    const byScore = filters.sort === 'recommended' ? b.score - a.score : 0;
    return byScore || (a.event.startsAt ?? '').localeCompare(b.event.startsAt ?? '') ||
      a.event.title.localeCompare(b.event.title, 'ru');
  }).map(({ event }) => event);
}
