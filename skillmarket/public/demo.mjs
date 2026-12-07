import { addDays, CITY, localDay, TIME_ZONE } from './domain.mjs';
import { normalizeEvent } from './records.mjs';

/** @param {Date} now */
export function demoEvents(now) {
  const today = localDay(now);
  const samples = [
    { slug: 'business-first-step', title: 'От идеи к первому клиенту', organizer: 'Клуб «Практика»', days: 1,
      start: '11:00', end: '13:00', format: 'workshop', topics: ['business', 'sales'], goals: ['launch', 'skills'],
      venue: 'Учебная аудитория', shortDescription: 'Проверь идею на простых примерах и собери план разговора с первым клиентом.' },
    { slug: 'marketing-lab', title: 'Маркетинг для малого бизнеса', organizer: 'Студия «Отклик»', days: 2,
      start: '18:30', end: '20:00', format: 'lecture', topics: ['marketing', 'creative'], goals: ['learn', 'skills'],
      venue: 'Лекционный зал', shortDescription: 'Разбери путь клиента и выбери каналы, с которых можно начать продвижение.' },
    { slug: 'founders-circle', title: 'Встреча предпринимателей', organizer: 'Сообщество «Круг»', days: 4,
      start: '17:00', end: '19:30', format: 'networking', topics: ['business', 'management'], goals: ['partners', 'team'],
      venue: 'Пространство для встреч', shortDescription: 'Расскажи о своём проекте в малой группе и познакомься с другими участниками.' },
    { slug: 'finance-model', title: 'Финансовая модель на практике', organizer: 'Бюро «Старт»', days: 6,
      start: '12:00', end: '14:00', format: 'training', topics: ['finance', 'business'], goals: ['skills', 'launch'],
      venue: 'Учебная аудитория', shortDescription: 'Посчитай постоянные расходы и точку безубыточности на учебном примере.', registrationStatus: 'closed' },
    { slug: 'ai-workshop', title: 'ИИ для небольших команд', organizer: 'Мастерская «Рост»', days: 9,
      start: '16:00', end: '18:00', format: 'workshop', topics: ['technology', 'management'], goals: ['learn', 'skills'],
      venue: 'Зал практикумов', shortDescription: 'Подбери рабочие задачи для ИИ и проверь качество ответов на примерах.' },
    { slug: 'pitch-evening', title: 'Открытый разбор питчей', organizer: 'Лаборатория «Проект»', days: 13,
      start: '18:00', end: '20:00', format: 'pitch', topics: ['finance', 'business'], goals: ['learn', 'investors'],
      venue: 'Зал встреч', shortDescription: 'Посмотри, какие вопросы инвесторы задают командам, и разбери структуру питча.' },
    { slug: 'creative-business', title: 'Бизнес в креативных индустриях', organizer: 'Студия «Отклик»', days: 18,
      start: '15:00', end: '16:30', format: 'meetup', topics: ['creative', 'business'], goals: ['partners', 'launch'],
      venue: 'Пространство для встреч', shortDescription: 'Обсуди с участниками, как определить аудиторию и найти первые проекты.', eventStatus: 'postponed' },
    { slug: 'team-meetup', title: 'Команда для нового проекта', organizer: 'Сообщество «Круг»', days: 20,
      start: '13:00', end: '14:30', format: 'meetup', topics: ['management'], goals: ['team', 'partners'],
      venue: 'Пространство для встреч', shortDescription: 'Открытое знакомство участников с разными навыками.', eventStatus: 'cancelled' },
  ];

  return samples.map(({ days, start, end, ...event }) => {
    const day = addDays(today, days);
    return normalizeEvent({
      id: `demo-${event.slug}`,
      startsAt: `${day}T${start}:00+07:00`,
      endsAt: `${day}T${end}:00+07:00`,
      timezone: TIME_ZONE,
      city: CITY,
      attendanceMode: 'in-person',
      price: 0,
      currency: 'RUB',
      audience: 'Начинающим предпринимателям и участникам небольших команд.',
      description: `${event.shortDescription} После основной части предусмотрено обсуждение с участниками.`,
      program: [
        { time: `${day}T${start}:00+07:00`, title: 'Начало и знакомство' },
        { time: new Date(Date.parse(`${day}T${start}:00+07:00`) + 15 * 60_000).toISOString(), title: 'Основная часть и вопросы' },
        { time: `${day}T${end}:00+07:00`, title: 'Завершение' },
      ],
      accessConditions: {
        summary: 'В этой демонстрации показан пример открытого бесплатного входа по регистрации.',
        freeAttendance: true, openToPublic: true, noPurchaseOrMembership: true,
        noEligibilityOrSelection: true, onsiteInCity: true, evidence: 'Вымышленная демонстрационная запись.',
      },
      registrationUrl: 'https://example.org/skillmarket-demo/registration',
      registrationStatus: 'open',
      registrationDeadline: `${addDays(day, -1)}T23:59:00+07:00`,
      sourceUrl: `https://example.org/skillmarket-demo/${event.slug}`,
      verifiedAt: today,
      eventStatus: 'scheduled',
      reviewStatus: 'published',
      ...event,
    });
  });
}
