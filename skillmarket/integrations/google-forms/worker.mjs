import { isRequestId, registrationEndpoint, validateRegistration } from '../../public/registration.mjs';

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
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  /** @param {number} status @param {Record<string, string | boolean>} data */
  const respond = (status, data) => Response.json(data, { status, headers });
  if (new URL(request.url).pathname !== '/register') return respond(404, { ok: false, code: 'path' });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return respond(405, { ok: false, code: 'method' });

  const script = registrationEndpoint(env.SKILLMARKET_SCRIPT_URL);
  const secret = env.SKILLMARKET_REGISTRATION_SECRET;
  if (!script || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(script) || !secret || !env.SKILLMARKET_EVENT_SLUG) {
    return respond(503, { ok: false, code: 'configuration' });
  }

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

  const { requestId, eventSlug } = input;
  try {
    const upstream = await send(script, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId, eventSlug, secret, ...data }),
      redirect: 'follow',
      signal: AbortSignal.timeout(25_000),
    });
    if (!upstream.ok) return respond(502, { ok: false, code: 'unconfirmed' });
    const answer = await upstream.json();
    if (answer?.code === 'closed') return respond(409, { ok: false, code: 'closed' });
    if (answer?.ok !== true || answer.requestId !== requestId || typeof answer.responseId !== 'string' || !answer.responseId) {
      return respond(502, { ok: false, code: 'unconfirmed' });
    }

    return respond(200, { ok: true, saved: true, requestId });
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
