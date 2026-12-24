/**
 * Official Kipps.AI REST API v1 Client (`https://backend.kipps.ai`)
 * Built strictly from Kipps OpenAPI 3.0.3 schema (`/api/schema/`).
 *
 * Dual-mode operation:
 *  - LIVE MODE: When `KIPPS_API_TOKEN` env var or per-request `kipps_token` is supplied,
 *    dispatches real authenticated HTTP calls to `https://backend.kipps.ai`.
 *  - ZERO-CREDIT SANDBOX MODE: When no token is supplied, returns the exact Kipps request
 *    payload and simulated upstream response without consuming Kipps org credits.
 */

const KIPPS_BASE_URL = (process.env.KIPPS_BASE_URL || 'https://backend.kipps.ai').replace(/\/$/, '');

function buildAuthHeader(token) {
  const clean = String(token || process.env.KIPPS_API_TOKEN || '').trim();
  if (!clean) return null;
  if (/^(Bearer|Token|Api-Key)\s+/i.test(clean)) return clean;
  // JWT tokens contain two dots; standard API keys are passed directly or as Bearer
  return clean.split('.').length === 3 ? `Bearer ${clean}` : `Bearer ${clean}`;
}

async function kippsRequest(path, { method = 'GET', body = null, token = null } = {}) {
  const auth = buildAuthHeader(token);
  const url = `${KIPPS_BASE_URL}${path}`;

  if (!auth) {
    return {
      mode: 'SANDBOX_MIRROR',
      upstream_url: url,
      method,
      sent: false,
      status: 200,
      payload: body,
      note: 'No KIPPS_API_TOKEN provided — mirrored locally with exact Kipps v1 schema (0 credits used).',
    };
  }

  try {
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: auth,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(7000),
    });

    const text = await res.text();
    let parsed = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // keep raw text
    }

    return {
      mode: 'LIVE_KIPPS_API',
      upstream_url: url,
      method,
      sent: true,
      ok: res.ok,
      status: res.status,
      payload: body,
      response: parsed,
    };
  } catch (err) {
    return {
      mode: 'LIVE_KIPPS_API_FALLBACK',
      upstream_url: url,
      method,
      sent: false,
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : String(err),
      payload: body,
    };
  }
}

export async function upsertKippsContact(contact, token) {
  const payload = {
    first_name: contact.first_name,
    last_name: contact.last_name,
    phone_number: contact.phone,
    country_code: contact.country_code || '+91',
    national_number: contact.national_number || String(contact.phone || '').replace(/^\+?91/, ''),
    email: contact.email || null,
    tags: contact.tags || [],
    custom_fields: {
      ...(contact.custom_fields || {}),
      crm_stage: contact.stage,
      lead_status: contact.lead_status,
    },
  };
  return kippsRequest('/api/v1/contacts/contacts/', { method: 'POST', body: payload, token });
}

export async function createKippsTag(name, token) {
  return kippsRequest('/api/v1/contacts/tags/', { method: 'POST', body: { name }, token });
}

export async function createKippsCustomField(field, token) {
  return kippsRequest('/api/v1/contacts/custom-fields/', {
    method: 'POST',
    body: {
      name: field.name,
      type: field.type || 'text',
      options: field.options || null,
    },
    token,
  });
}

export async function upsertKippsCampaignLead({ phone_number, status = 'Contacted', lead_status = 'Hot' }, token) {
  return kippsRequest('/campaign/leads/', {
    method: 'POST',
    body: { phone_number, status, lead_status },
    token,
  });
}

export async function sendKippsWhatsAppTemplate({ agent_uuid = null, to, template_name, parameters = {} }, token) {
  return kippsRequest('/integrations/whatsapp-agent/send-template/', {
    method: 'POST',
    body: {
      agent_uuid,
      to,
      template_name,
      parameters,
    },
    token,
  });
}

export async function registerKippsVoiceFallbackCall({ phone_call_id, caller_number }, token) {
  return kippsRequest('/api/v1/contacts/contacts/from-call/', {
    method: 'POST',
    body: { phone_call_id, caller_number },
    token,
  });
}

export async function checkKippsProfile(token) {
  return kippsRequest('/tenant/user-profile/', { method: 'GET', token });
}
