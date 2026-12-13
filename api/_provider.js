const PROVIDERS = {
  openai: { kind: 'openai', base: 'https://api.openai.com/v1' },
  groq: { kind: 'openai', base: 'https://api.groq.com/openai/v1' },
  groqcloud: { kind: 'openai', base: 'https://api.groq.com/openai/v1' },
  openrouter: { kind: 'openai', base: 'https://openrouter.ai/api/v1' },
  unorouter: { kind: 'openai', base: 'https://api.unorouter.com/v1' },
  nvidia: { kind: 'openai', base: 'https://integrate.api.nvidia.com/v1' },
  nim: { kind: 'openai', base: 'https://integrate.api.nvidia.com/v1' },
  aiml: { kind: 'openai', base: 'https://api.aimlapi.com/v1' },
  'ai/ml': { kind: 'openai', base: 'https://api.aimlapi.com/v1' },
  gemini: { kind: 'gemini', base: 'https://generativelanguage.googleapis.com' },
  'gemini ai studio': { kind: 'gemini', base: 'https://generativelanguage.googleapis.com' },
  anthropic: { kind: 'anthropic', base: 'https://api.anthropic.com' },
  custom: { kind: 'openai', base: '' }
};

function json(res, status, body) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}
function assertMethod(req, res) {
  if (req.method !== 'POST') { json(res, 405, { error: 'Use POST.' }); return false; }
  return true;
}
function getConfig(body) {
  const provider = String(body.provider || 'custom').toLowerCase();
  const preset = PROVIDERS[provider] || PROVIDERS.custom;
  const kind = body.kind || preset.kind;
  const key = String(body.key || '').trim();
  const endpoint = String(body.endpoint || preset.base || '').trim().replace(/\/+$/, '');
  if (!key) throw new Error('API key is required.');
  if (!['openai', 'gemini', 'anthropic'].includes(kind)) throw new Error('Unsupported API format.');
  if (!endpoint) throw new Error('API base URL is required.');
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('API endpoint must be an HTTPS URL without embedded credentials.');
  if (url.hostname === 'localhost' || url.hostname.endsWith('.local') || /^127\.|^10\.|^192\.168\.|^169\.254\./.test(url.hostname) || /^172\.(1[6-9]|2\d|3[01])\./.test(url.hostname)) {
    throw new Error('Local and private-network API endpoints are not allowed.');
  }
  return { provider, kind, key, endpoint };
}
async function upstream(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally { clearTimeout(timer); }
}
async function readJson(response) {
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; }
  catch { throw new Error(`Provider returned non-JSON response (HTTP ${response.status}).`); }
  if (!response.ok) throw new Error(data?.error?.message || data?.message || `Provider returned HTTP ${response.status}.`);
  return data;
}
module.exports = { PROVIDERS, json, assertMethod, getConfig, upstream, readJson };
