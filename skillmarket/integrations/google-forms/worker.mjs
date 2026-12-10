import { isRequestId, registrationEndpoint, registrationAvailability, validateRegistration } from '../../public/registration.mjs';

/** @typedef {{
 *   SKILLMARKET_SITE_ORIGIN?: string, SKILLMARKET_EVENT_SLUG?: string,
 *   SKILLMARKET_SCRIPT_URL?: string, SKILLMARKET_REGISTRATION_SECRET?: string
 * }} Env */

/** @param {Request} request @param {Env} env @param {typeof fetch} send */
export async function handleRegistration(request, env, send = fetch) {
  const origin = request.headers.get('Origin');
  if (!origin || origin !== env.SKILLMARKET_SITE_ORIGIN) {
    return Response.json({ ok: false, code: 'origin' }, { status: 403, headers: { Vary: 'Origin' } });
  }
  const headers = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  /** @param {number} status @param {Record<string, unknown>} data */
  const respond = (status, data) => Response.json(data, { status, headers });
  const url = new URL(request.url);
  const statusRequest = url.pathname === '/status';
  if (!statusRequest && url.pathname !== '/register') return respond(404, { ok: false, code: 'path' });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== (statusRequest ? 'GET' : 'POST')) return respond(405, { ok: false, code: 'method' });

  const script = registrationEndpoint(env.SKILLMARKET_SCRIPT_URL);
  const secret = env.SKILLMARKET_REGISTRATION_SECRET;
  if (!script || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(script) || !secret || !env.SKILLMARKET_EVENT_SLUG) {
    return respond(503, { ok: false, code: 'configuration' });
  }

  let requestId = '';
  let payload;
  if (statusRequest) {
    const eventSlug = url.searchParams.get('event');
    if (eventSlug !== env.SKILLMARKET_EVENT_SLUG) return respond(400, { ok: false, code: 'input' });
    payload = { action: 'status', eventSlug, secret };
  } else {
    let input;
    try {
      if (Number(request.headers.get('Content-Length')) > 4096) return respond(413, { ok: false, code: 'input' });
      const body = await request.text();
      if (body.length > 4096) return respond(413, { ok: false, code: 'input' });
      input = JSON.parse(body);
    } catch {
      return respond(400, { ok: false, code: 'input' });
    }
    const { data } = validateRegistration(input);
    if (!data || !isRequestId(input?.requestId) || input.eventSlug !== env.SKILLMARKET_EVENT_SLUG) {
      return respond(400, { ok: false, code: 'input' });
    }
    requestId = input.requestId;
    payload = { requestId, eventSlug: input.eventSlug, secret, ...data };
  }

  try {
    const upstream = await send(script, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: AbortSignal.timeout(25_000),
    });
    if (!upstream.ok) return respond(502, { ok: false, code: 'unconfirmed' });
    const answer = await upstream.json();
    const availability = registrationAvailability(answer?.availability);
    if (statusRequest) {
      return answer?.ok === true && availability
        ? respond(200, { ok: true, availability })
        : respond(502, { ok: false, code: 'unconfirmed' });
    }
    const extra = availability ? { availability } : {};
    if (answer?.code === 'closed' || answer?.code === 'full') {
      return respond(409, { ok: false, code: answer.code, ...extra });
    }
    if (answer?.ok !== true || answer.requestId !== requestId || typeof answer.responseId !== 'string' || !answer.responseId) {
      return respond(502, { ok: false, code: 'unconfirmed' });
    }

    return respond(200, { ok: true, saved: true, requestId, ...extra });
  } catch {
    return respond(502, { ok: false, code: 'unconfirmed' });
  }
}

export default {
  /** @param {Request} request @param {Env} env */
  fetch(request, env) {
    return handleRegistration(request, env);
  },
};
