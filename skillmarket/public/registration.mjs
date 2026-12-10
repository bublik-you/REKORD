export const nameLimit = 120;
export const fieldLabels = { firstName: 'Имя', lastName: 'Фамилия', age: 'Возраст' };
const names = /** @type {const} */ (['firstName', 'lastName']);
const fields = /** @type {const} */ (['firstName', 'lastName', 'age']);

/** @typedef {{ firstName: string, lastName: string, age: number }} RegistrationFields */
/** @typedef {Partial<Record<keyof typeof fieldLabels, string>>} FieldErrors */
/** @typedef {{ capacity: number, registered: number, remaining: number, state: 'open' | 'full' | 'closed' }} RegistrationAvailability */

/** @param {string | null | undefined} value */
export function isPublishedGoogleForm(value) {
  const url = value ? URL.parse(value) : null;
  return url?.origin === 'https://docs.google.com' && /^\/forms\/d\/e\/[\w-]+\/viewform\/?$/.test(url.pathname);
}

/** @param {string | null | undefined} value */
export function registrationEndpoint(value) {
  const url = value ? URL.parse(value) : null;
  if (url?.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
  return url.href;
}

/** @param {unknown} value @returns {value is string} */
export function isRequestId(value) {
  return typeof value === 'string' && /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value);
}

/** @param {unknown} value @returns {RegistrationAvailability | null} */
export function registrationAvailability(value) {
  if (!value || typeof value !== 'object') return null;
  const { capacity, registered, remaining, state } = /** @type {Record<string, unknown>} */ (value);
  if (typeof capacity !== 'number' || !Number.isSafeInteger(capacity) || capacity < 1 ||
      typeof registered !== 'number' || !Number.isSafeInteger(registered) || registered < 0 ||
      remaining !== Math.max(0, capacity - registered) ||
      (state !== 'open' && state !== 'full' && state !== 'closed') ||
      (remaining === 0) !== (state === 'full')) return null;
  return { capacity, registered, remaining, state };
}

/** @param {unknown} input @returns {{ data: RegistrationFields | null, errors: FieldErrors }} */
export function validateRegistration(input) {
  const row = input && typeof input === 'object' ? /** @type {Record<string, unknown>} */ (input) : {};
  const data = { firstName: '', lastName: '', age: 0 };
  /** @type {FieldErrors} */
  const errors = {};
  for (const name of names) {
    const raw = row[name];
    const cleaned = typeof raw === 'string' ? raw.trim().replace(/\s+/gu, ' ') : '';
    if (!cleaned) errors[name] = name === 'firstName' ? 'Введите имя.' : 'Введите фамилию.';
    else if (cleaned.length > nameLimit) errors[name] = `Введите не более ${nameLimit} символов.`;
    else data[name] = cleaned;
  }
  const ageText = typeof row.age === 'string' ? row.age.trim() : typeof row.age === 'number' ? String(row.age) : '';
  const age = Number(ageText);
  if (!/^\d+$/.test(ageText) || !Number.isSafeInteger(age) || age < 1) {
    errors.age = 'Укажите возраст целым числом больше нуля.';
  } else data.age = age;
  return { data: Object.keys(errors).length ? null : data, errors };
}

/** @param {HTMLFormElement} form @param {string} endpoint @param {string} eventSlug @param {string} success */
export function bindRegistrationForm(form, endpoint, eventSlug, success) {
  const submit = form.querySelector('button[type="submit"]');
  const result = form.parentElement?.querySelector('[data-registration-result]');
  if (!(submit instanceof HTMLButtonElement) || !(result instanceof HTMLElement)) return;
  const availability = form.parentElement?.querySelector('[data-registration-availability]');
  const inputs = form.querySelectorAll('input');
  let busy = false;
  let finished = false;
  let requestId = '';
  let previous = '';
  let availabilityRequest = 0;
  /** @type {RegistrationAvailability | null} */
  let seats = null;
  const statusUrl = new URL('status', endpoint);
  statusUrl.searchParams.set('event', eventSlug);

  function canRegister() {
    return !availability || seats?.state === 'open';
  }

  function updateSubmit() {
    if (submit instanceof HTMLButtonElement) submit.disabled = busy || finished || !canRegister();
  }

  /** @param {RegistrationAvailability | null} snapshot */
  function showAvailability(snapshot) {
    if (!(availability instanceof HTMLElement)) return;
    seats = snapshot;
    let message = 'Не удалось проверить свободные места. Счётчик обновится автоматически.';
    if (snapshot) {
      const count = `Записались ${snapshot.registered} из ${snapshot.capacity}.`;
      if (snapshot.state === 'full') message = `Все места заняты. ${count}`;
      else if (snapshot.state === 'closed') message = `Регистрация закрыта. ${count}`;
      else message = `${count} Свободных мест: ${snapshot.remaining}.`;
    }
    if (availability.textContent !== message) availability.textContent = message;
    availability.dataset.state = snapshot?.state ?? 'unavailable';
    updateSubmit();
  }

  async function refreshAvailability() {
    const sequence = ++availabilityRequest;
    /** @type {RegistrationAvailability | null} */
    let snapshot = null;
    try {
      const response = await fetch(statusUrl, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(12_000) });
      if (response.ok) {
        const answer = await response.json();
        if (answer?.ok === true) snapshot = registrationAvailability(answer.availability);
      }
    } catch {
      // The next poll retries the public status request.
    }
    if (sequence === availabilityRequest && form.isConnected) showAvailability(snapshot);
  }

  if (availability) {
    const poll = () => {
      if (!form.isConnected) {
        clearInterval(interval);
        document.removeEventListener('visibilitychange', poll);
      } else if (!document.hidden) void refreshAvailability();
    };
    const interval = setInterval(poll, 15_000);
    document.addEventListener('visibilitychange', poll);
    updateSubmit();
    poll();
  }

  /** @param {string} message @param {'sending' | 'error' | 'success' | ''} state */
  function showResult(message, state) {
    if (!(result instanceof HTMLElement)) return;
    result.textContent = message;
    result.dataset.state = state;
    result.hidden = !message;
  }

  /** @param {keyof typeof fieldLabels} name @param {string} message */
  function showError(name, message) {
    const control = form.elements.namedItem(name);
    if (control instanceof HTMLInputElement) {
      if (message) control.setAttribute('aria-invalid', 'true');
      else control.removeAttribute('aria-invalid');
    }
    const hint = form.querySelector(`[data-field-error="${name}"]`);
    if (hint instanceof HTMLElement) {
      hint.textContent = message;
      hint.hidden = !message;
    }
  }

  form.addEventListener('input', ({ target }) => {
    for (const name of fields) if (target === form.elements.namedItem(name)) showError(name, '');
    if (!busy) showResult('', '');
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || finished || !canRegister()) return;
    const { data, errors } = validateRegistration(Object.fromEntries(new FormData(form)));
    for (const name of fields) showError(name, errors[name] ?? '');
    if (!data) {
      showResult('', '');
      const invalid = form.querySelector('input[aria-invalid="true"]');
      if (invalid instanceof HTMLInputElement) {
        invalid.scrollIntoView({ block: 'center' });
        invalid.focus({ preventScroll: true });
      }
      return;
    }

    const serial = JSON.stringify(data);
    if (serial !== previous) {
      requestId = crypto.randomUUID();
      previous = serial;
    }
    busy = true;
    submit.disabled = true;
    for (const input of inputs) input.readOnly = true;
    submit.textContent = 'Отправляем…';
    form.setAttribute('aria-busy', 'true');
    showResult('Отправляем данные в Google Форму…', 'sending');

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventSlug, requestId, ...data }),
        signal: AbortSignal.timeout(30_000),
        credentials: 'omit',
      });
      const answer = await response.json();
      const updatedSeats = registrationAvailability(answer?.availability);
      if (availability && updatedSeats) {
        availabilityRequest += 1;
        showAvailability(updatedSeats);
      }
      if (!response.ok || answer?.ok !== true || answer.saved !== true || answer.requestId !== requestId) {
        if (answer?.code === 'full') showResult('Все места заняты.', 'error');
        else if (answer?.code === 'closed') showResult('Регистрация закрыта.', 'error');
        else showResult('Не удалось подтвердить запись. Повторите отправку.', 'error');
        if (availability && !updatedSeats) {
          if (answer?.code === 'full' || answer?.code === 'closed') showAvailability(null);
          void refreshAvailability();
        }
        return;
      }
      finished = true;
      form.reset();
      form.hidden = true;
      const fallback = form.parentElement?.querySelector('.registration-fallback');
      if (fallback instanceof HTMLElement) fallback.hidden = true;
      showResult(success, 'success');
      result.focus();
      if (availability && !updatedSeats) void refreshAvailability();
    } catch {
      showResult('Не удалось подтвердить запись. Повторите отправку.', 'error');
    } finally {
      busy = false;
      updateSubmit();
      for (const input of inputs) input.readOnly = false;
      submit.textContent = 'Зарегистрироваться';
      form.removeAttribute('aria-busy');
    }
  });
}
