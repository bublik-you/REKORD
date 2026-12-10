const FIELD_TITLES = { firstName: 'Имя', lastName: 'Фамилия', age: 'Возраст' };
const CAPACITY = 20;

function openRegistrationForm_(properties) {
  const formId = properties.getProperty('SKILLMARKET_FORM_ID');
  if (!formId) throw new Error('Задайте SKILLMARKET_FORM_ID в свойствах скрипта.');
  return FormApp.openById(formId);
}

function questionIds_(form) {
  const decorative = [FormApp.ItemType.SECTION_HEADER, FormApp.ItemType.PAGE_BREAK, FormApp.ItemType.IMAGE, FormApp.ItemType.VIDEO];
  const questions = form.getItems().filter((item) => !decorative.includes(item.getType()));
  if (questions.length !== 3 || form.collectsEmail()) throw new Error('В форме должны быть только три вопроса без сбора электронной почты.');

  const ids = {};
  for (const [field, title] of Object.entries(FIELD_TITLES)) {
    const matches = questions.filter((item) => item.getTitle().trim() === title);
    if (matches.length !== 1 || matches[0].getType() !== FormApp.ItemType.TEXT || !matches[0].asTextItem().isRequired()) {
      throw new Error(`Вопрос «${title}» должен быть обязательным и иметь тип «Краткий ответ».`);
    }
    ids[field] = matches[0].getId();
  }
  return ids;
}

// Запустите вручную от имени владельца. Функция читает структуру формы.
function checkSkillmarketForm() {
  const form = openRegistrationForm_(PropertiesService.getScriptProperties());
  const ids = questionIds_(form);
  Logger.log({ ids, capacity: CAPACITY, registered: form.getResponses().length, acceptingResponses: form.isAcceptingResponses() });
}

function result_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function availability_(form, closesAt, registered = form.getResponses().length) {
  const remaining = Math.max(0, CAPACITY - registered);
  const state = remaining === 0 ? 'full' : Date.now() >= closesAt || !form.isAcceptingResponses() ? 'closed' : 'open';
  return { capacity: CAPACITY, registered, remaining, state };
}

function closeFullForm_(form, registered) {
  if (registered >= CAPACITY && form.isAcceptingResponses()) form.setAcceptingResponses(false);
}

// Run once as the form owner to cover responses sent through the public Google Form.
function installCapacityTrigger() {
  const form = openRegistrationForm_(PropertiesService.getScriptProperties());
  const installed = ScriptApp.getProjectTriggers().some((trigger) =>
    trigger.getHandlerFunction() === 'closeFullFormOnSubmit' && trigger.getTriggerSourceId() === form.getId()
  );
  if (!installed) ScriptApp.newTrigger('closeFullFormOnSubmit').forForm(form).onFormSubmit().create();
  closeFullFormOnSubmit();
}

function closeFullFormOnSubmit(event) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30_000);
  try {
    const form = openRegistrationForm_(PropertiesService.getScriptProperties());
    if (event?.source && event.source.getId() !== form.getId()) return;
    closeFullForm_(form, form.getResponses().length);
  } finally {
    lock.releaseLock();
  }
}

function doPost(event) {
  try {
    const properties = PropertiesService.getScriptProperties();
    const secret = properties.getProperty('SKILLMARKET_REGISTRATION_SECRET');
    const input = JSON.parse(event.postData.contents);
    if (!secret || input?.secret !== secret || input.eventSlug !== properties.getProperty('SKILLMARKET_EVENT_SLUG')) {
      return result_({ ok: false, code: 'access' });
    }
    const closesAt = Date.parse(properties.getProperty('SKILLMARKET_CLOSES_AT') || '');
    if (!Number.isFinite(closesAt)) return result_({ ok: false, code: 'configuration' });
    if (input.action === 'status') {
      return result_({ ok: true, availability: availability_(openRegistrationForm_(properties), closesAt) });
    }
    if (!/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(input.requestId)) {
      return result_({ ok: false, code: 'input' });
    }
    const firstName = typeof input.firstName === 'string' ? input.firstName.trim().replace(/\s+/gu, ' ') : '';
    const lastName = typeof input.lastName === 'string' ? input.lastName.trim().replace(/\s+/gu, ' ') : '';
    if (!firstName || !lastName || firstName.length > 120 || lastName.length > 120 ||
        !Number.isSafeInteger(input.age) || input.age < 1) {
      return result_({ ok: false, code: 'input' });
    }

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) return result_({ ok: false, code: 'retry' });
    try {
      const requestId = input.requestId;
      const key = `response.${requestId}`;
      const previous = properties.getProperty(key);
      if (previous === 'pending') return result_({ ok: false, code: 'unconfirmed' });
      if (previous) return result_({ ok: true, requestId, responseId: previous });

      const form = openRegistrationForm_(properties);
      // Check the same form that stores the response while submissions are serialized.
      const availability = availability_(form, closesAt);
      if (availability.state !== 'open') return result_({ ok: false, code: availability.state, availability });

      const answers = { firstName, lastName, age: String(input.age) };
      const ids = questionIds_(form);
      const response = form.createResponse();
      for (const [field, value] of Object.entries(answers)) {
        response.withItemResponse(form.getItemById(ids[field]).asTextItem().createResponse(value));
      }

      // Mark the attempt before submit so a lost response cannot create a duplicate.
      properties.setProperty(key, 'pending');
      const responseId = response.submit().getId();
      if (!responseId) return result_({ ok: false, code: 'unconfirmed' });
      properties.setProperty(key, responseId);
      const registered = availability.registered + 1;
      try {
        closeFullForm_(form, registered);
      } catch {
        console.warn('Ответ сохранён. Закрыть Google Форму при заполнении не удалось.');
      }
      return result_({ ok: true, requestId, responseId, availability: availability_(form, closesAt, registered) });
    } finally {
      lock.releaseLock();
    }
  } catch {
    return result_({ ok: false, code: 'unconfirmed' });
  }
}
