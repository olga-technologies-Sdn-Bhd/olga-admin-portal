// Writes dist/config.json and dist/staticwebapp.config.json for one environment from env vars.
// Used by the deploy workflow; values come from the GitHub Environment (dev / prd).
// ADMIN_API_BASE_URL is optional: it defaults to the environment's URL in environments.json.
import { readFileSync, writeFileSync } from 'node:fs';

const endpoints = JSON.parse(readFileSync('environments.json', 'utf8'));
const env = process.env;
if (!['dev', 'staging', 'production'].includes(env.ADMIN_ENVIRONMENT)) {
  throw new Error('ADMIN_ENVIRONMENT must be dev, staging, or production');
}
if (env.ADMIN_AUTH_MODE && env.ADMIN_AUTH_MODE !== 'entra') {
  throw new Error('Hosted deployments require Entra authentication');
}
const required = ['ADMIN_AUTH_AUTHORITY', 'ADMIN_AUTH_CLIENT_ID', 'ADMIN_AUTH_API_SCOPES'];
const missing = required.filter((key) => !env[key]?.trim());
if (missing.length) {
  console.error(`Missing required variables: ${missing.join(', ')}`);
  process.exit(1);
}

function parseHttpsUrl(value, label) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`${label} must be a valid https URL`); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error(`${label} must use https without credentials, query, or fragment`);
  }
  return url;
}

const apiUrl = parseHttpsUrl(env.ADMIN_API_BASE_URL || endpoints[env.ADMIN_ENVIRONMENT]?.apiBaseUrl, 'ADMIN_API_BASE_URL');
const apiBaseUrl = apiUrl.href.replace(/\/$/, '');
const authority = parseHttpsUrl(env.ADMIN_AUTH_AUTHORITY, 'ADMIN_AUTH_AUTHORITY').href;
const apiScopes = env.ADMIN_AUTH_API_SCOPES.split(/[\s,]+/).filter(Boolean);
if (!apiScopes.length) throw new Error('ADMIN_AUTH_API_SCOPES must contain at least one scope');
const requestTimeoutMs = Number(env.ADMIN_REQUEST_TIMEOUT_MS || 15000);
if (!Number.isSafeInteger(requestTimeoutMs) || requestTimeoutMs <= 0 || requestTimeoutMs > 2_147_483_647) {
  throw new Error('ADMIN_REQUEST_TIMEOUT_MS must be a positive integer within the browser timer range');
}

const config = {
  environment: env.ADMIN_ENVIRONMENT,
  apiBaseUrl,
  useMocks: false,
  requestTimeoutMs,
  auth: {
    mode: 'entra',
    authority,
    clientId: env.ADMIN_AUTH_CLIENT_ID.trim(),
    apiScopes,
  },
};
writeFileSync('dist/config.json', JSON.stringify(config, null, 2));

const swa = JSON.parse(readFileSync('staticwebapp.config.json', 'utf8'));
swa.globalHeaders['Content-Security-Policy'] = swa.globalHeaders['Content-Security-Policy']
  .replace('__API_ORIGIN__', apiUrl.origin)
  .replaceAll('__AUTH_ORIGIN__', new URL(authority).origin);
writeFileSync('dist/staticwebapp.config.json', JSON.stringify(swa, null, 2));

console.log(`Wrote config for "${config.environment}" -> ${apiBaseUrl}`);
