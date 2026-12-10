export const nameLimit = 120;
export const fieldLabels = { firstName: 'Имя', lastName: 'Фамилия', age: 'Возраст' };
const names = /** @type {const} */ (['firstName', 'lastName']);
const fields = /** @type {const} */ (['firstName', 'lastName', 'age']);

/** @typedef {{ firstName: string, lastName: string, age: number }} RegistrationFields */
/** @typedef {Partial<Record<keyof typeof fieldLabels, string>>} FieldErrors */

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
  const inputs = form.querySelectorAll('input');
  let busy = false;
  let finished = false;
  let requestId = '';
  let previous = '';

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
    if (busy || finished) return;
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
      if (!response.ok || answer?.ok !== true || answer.saved !== true || answer.requestId !== requestId) {
        if (answer?.code === 'closed') showResult('Регистрация закрыта.', 'error');
        else showResult('Не удалось подтвердить запись. Повторите отправку.', 'error');
        return;
      }
      finished = true;
      form.reset();
      form.hidden = true;
      const fallback = form.parentElement?.querySelector('.registration-fallback');
      if (fallback instanceof HTMLElement) fallback.hidden = true;
      showResult(success, 'success');
      result.focus();
    } catch {
      showResult('Не удалось подтвердить запись. Повторите отправку.', 'error');
    } finally {
      busy = false;
      submit.disabled = finished;
      for (const input of inputs) input.readOnly = false;
      submit.textContent = 'Зарегистрироваться';
      form.removeAttribute('aria-busy');
    }
  });
}
