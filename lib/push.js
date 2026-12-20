'use strict';
/* =====================================================================
   Push notifications through Firebase Cloud Messaging (HTTP v1 API).
   No extra packages: the service-account JWT is signed with node:crypto.

   Configuration (either an environment variable or a Render "Secret File"):
     FCM_SERVICE_ACCOUNT  or /etc/secrets/firebase-service-account.json
         the service-account key (Firebase console > Project settings >
         Service accounts > Generate new private key). Raw JSON or base64.
     FCM_GOOGLE_SERVICES  or /etc/secrets/google-services.json
         google-services.json of the Android app com.marketingpro.marketer.
         Its public client values are handed to the app at runtime, so the
         APK needs no rebuild.
   ===================================================================== */
const fs = require('node:fs');
const crypto = require('node:crypto');

const PACKAGES = { marketer: 'com.marketingpro.marketer', supplier: 'com.marketingpro.supplier', shop: 'com.marketingpro.shop' };
const OAUTH_URL = process.env.FCM_OAUTH_URL || 'https://oauth2.googleapis.com/token';
const SEND_URL = process.env.FCM_SEND_URL || 'https://fcm.googleapis.com/v1/projects/{project}/messages:send';

function readJson(envName, file) {
  let raw = process.env[envName] || '';
  if (!raw && fs.existsSync(file)) raw = fs.readFileSync(file, 'utf8');
  raw = raw.trim();
  if (!raw) return null;
  if (!raw.startsWith('{')) raw = Buffer.from(raw, 'base64').toString('utf8');
  try { return JSON.parse(raw); } catch { console.error(`${envName}: not valid JSON`); return null; }
}

function loadConfig() {
  const sa = readJson('FCM_SERVICE_ACCOUNT', '/etc/secrets/firebase-service-account.json');
  const gs = readJson('FCM_GOOGLE_SERVICES', '/etc/secrets/google-services.json');
  if (!sa || !gs) return null;
  const pick = pkg => (gs.client || []).find(c => c.client_info && c.client_info.android_client_info && c.client_info.android_client_info.package_name === pkg);
  const found = Object.fromEntries(Object.entries(PACKAGES).map(([k, pkg]) => [k, pick(pkg)]).filter(([, c]) => c));
  const missing = Object.entries(PACKAGES).filter(([k]) => !found[k]).map(([, pkg]) => pkg);
  if (missing.length) console.warn(`google-services.json (project ${gs.project_info && gs.project_info.project_id}) has no Android app for: ${missing.join(', ')} — add it in Firebase, download the file again and replace FCM_GOOGLE_SERVICES`);
  if (!Object.keys(found).length) { console.error(`google-services.json has no Android app with package ${Object.values(PACKAGES).join(' or ')}`); return null; }
  if (!sa.private_key || !sa.client_email) { console.error('FCM service account: missing private_key/client_email'); return null; }
  const projectId = sa.project_id || gs.project_info.project_id;
  return {
    sa, projectId,
    // public values each app needs to initialise Firebase (not secrets)
    clients: Object.fromEntries(Object.entries(found).map(([k, client]) => [k, {
      projectId: gs.project_info.project_id,
      senderId: String(gs.project_info.project_number),
      appId: client.client_info.mobilesdk_app_id,
      apiKey: (client.api_key && client.api_key[0] && client.api_key[0].current_key) || '',
      storageBucket: gs.project_info.storage_bucket || ''
    }]))
  };
}

const b64u = b => Buffer.from(b).toString('base64url');
function createPush({ onDeadToken, log = console }) {
  const cfg = loadConfig();
  let access = null, pending = null; // cached { token, exp } and the request in flight

  function accessToken() {
    if (access && access.exp - 60e3 > Date.now()) return Promise.resolve(access.token);
    if (!pending) pending = fetchToken().finally(() => { pending = null; });
    return pending;
  }
  async function fetchToken() {
    const now = Math.floor(Date.now() / 1000);
    const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claim = b64u(JSON.stringify({ iss: cfg.sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: cfg.sa.token_uri || OAUTH_URL, iat: now, exp: now + 3600 }));
    const sig = crypto.createSign('RSA-SHA256').update(head + '.' + claim).sign(cfg.sa.private_key).toString('base64url');
    const res = await fetch(OAUTH_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + claim + '.' + sig })
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.access_token) throw new Error('oauth ' + res.status + ' ' + (j.error || ''));
    access = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
    return access.token;
  }

  async function sendOne(token, title, body, data) {
    const tk = await accessToken();
    const res = await fetch(SEND_URL.replace('{project}', encodeURIComponent(cfg.projectId)), {
      method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: {
        token, notification: { title, body }, data: data || {},
        android: { priority: 'high', notification: { channel_id: 'updates', icon: 'ic_stat_notify', color: '#10B981' } }
      } })
    });
    if (res.ok) return true;
    const j = await res.json().catch(() => ({}));
    const st = (j.error && j.error.status) || '';
    const codes = JSON.stringify(j.error && j.error.details || []);
    if (res.status === 404 || st === 'NOT_FOUND' || /UNREGISTERED/.test(codes) || (st === 'INVALID_ARGUMENT' && /registration token/i.test((j.error && j.error.message) || ''))) { onDeadToken(token); return false; }
    if (res.status === 401) access = null;
    throw new Error('fcm ' + res.status + ' ' + st);
  }

  return {
    enabled: !!cfg,
    clientConfig: cfg ? cfg.clients.marketer || null : null,
    clientConfigs: cfg ? cfg.clients : {},
    /* fire and forget: never blocks or fails the API request that caused it */
    send(tokens, title, body, data) {
      if (!cfg || !tokens.length) return;
      for (const t of tokens) sendOne(t, title, body, data).catch(e => log.error(new Date().toISOString(), 'push failed:', e.message));
    }
  };
}

module.exports = { createPush, loadConfig };
