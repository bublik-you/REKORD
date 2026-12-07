/** @typedef {import('./domain.mjs').EventRecord} EventRecord */

const utf8 = new TextEncoder();

/** @param {string} text */
function escapeText(text) {
  return text.replaceAll('\\', '\\\\').replace(/\r?\n/g, '\\n').replaceAll(';', '\\;').replaceAll(',', '\\,');
}

/** @param {string} instant */
function dateValue(instant) {
  return instant.replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

/** @param {string} line */
function fold(line) {
  let length = 0;
  let result = '';
  for (const character of line) {
    const bytes = utf8.encode(character).length;
    if (length + bytes > 75) {
      result += '\r\n ';
      length = 1;
    }
    result += character;
    length += bytes;
  }
  return result;
}

/** @param {EventRecord} event @param {Date} now @param {boolean} demo */
export function calendarFile(event, now, demo) {
  if (!event.startsAt) throw new Error('Время начала не опубликовано');
  const location = [event.city, event.address, event.venue].filter(Boolean).join(', ');
  const description = [event.shortDescription ?? event.description, demo ? 'Демонстрационное событие.' : event.sourceUrl]
    .filter(Boolean).join('\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Skillmarket//Business Events//RU',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${demo ? 'demo-' : ''}${event.slug}@skillmarket`,
    `DTSTAMP:${dateValue(now.toISOString())}`,
    `DTSTART:${dateValue(event.startsAt)}`,
    ...(event.endsAt ? [`DTEND:${dateValue(event.endsAt)}`] : []),
    `SUMMARY:${escapeText(demo ? `[Демо] ${event.title}` : event.title)}`,
    `LOCATION:${escapeText(location)}`,
    `DESCRIPTION:${escapeText(description)}`,
    ...(!demo && event.sourceUrl ? [`URL:${event.sourceUrl}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}
