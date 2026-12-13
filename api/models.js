const { json, assertMethod, getConfig, upstream, readJson } = require('./_provider');

function isFreeTierModel(provider, model) {
  const id = String(model || '').toLowerCase();
  switch (String(provider || '').toLowerCase()) {
    case 'openrouter':
    case 'unorouter': return id === 'openrouter/free' || id.endsWith(':free');
    case 'gemini': {
      const freePrefixes = [
        'gemini-2.5-flash',
        'gemini-3-flash',
        'gemini-3.1-flash-lite',
        'gemini-3.5-flash',
        'gemini-3.6-flash',
        'gemini-3.8-flash',
        'gemini-4-hydrogen',
        'gemini-robotics-er-2',
        'gemma-4'
      ];
      return !id.includes('-image') && freePrefixes.some(prefix => id === prefix || id.startsWith(prefix + '-'));
    }
    case 'groq':
    case 'nvidia': return true;
    default: return false;
  }
}

module.exports = async (req, res) => {
  if (!assertMethod(req, res)) return;
  try {
    const cfg = getConfig(req.body || {});
    const models = [];
    if (cfg.kind === 'gemini') {
      let pageToken = '';
      do {
        const url = new URL(cfg.endpoint + '/v1beta/models');
        url.searchParams.set('key', cfg.key);
        if (pageToken) url.searchParams.set('pageToken', pageToken);
        const data = await readJson(await upstream(url));
        for (const m of data.models || []) {
          const rawId = String(m.name || '');
          const id = rawId.startsWith('models/') ? rawId.slice(7) : rawId;
          if ((m.supportedGenerationMethods || []).includes('generateContent') && isFreeTierModel(cfg.provider, id)) models.push({ id, label: m.displayName || id, freeTier: true });
        }
        pageToken = data.nextPageToken || '';
      } while (pageToken);
    } else if (cfg.kind === 'anthropic') {
      let afterId = '';
      do {
        const url = new URL(cfg.endpoint + '/v1/models');
        url.searchParams.set('limit', '100');
        if (afterId) url.searchParams.set('after_id', afterId);
        const data = await readJson(await upstream(url, { headers: { 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01' } }));
        for (const m of data.data || []) if (isFreeTierModel(cfg.provider, m.id)) models.push({ id: m.id, label: m.display_name || m.id, freeTier: true });
        afterId = data.has_more ? (data.last_id || '') : '';
        if (data.has_more && !afterId) break;
      } while (afterId);
    } else {
      const headers = { Authorization: 'Bearer ' + cfg.key };
      if (cfg.provider === 'openrouter') { headers['HTTP-Referer'] = 'https://vercel.app'; headers['X-Title'] = 'AI Chat Desk'; }
      const data = await readJson(await upstream(cfg.endpoint + '/models', { headers }));
      for (const m of (data.data || data.models || [])) {
        const id = m.id || m.name;
        if (id && isFreeTierModel(cfg.provider, id)) models.push({ id, label: m.name && m.name !== id ? m.name + ' (' + id + ')' : id, freeTier: true });
      }
      if (cfg.provider === 'openrouter' && !models.some(m => m.id === 'openrouter/free')) models.push({ id: 'openrouter/free', label: 'Free model router (openrouter/free)', freeTier: true });
    }
    const unique = [...new Map(models.filter(m => m.id).map(m => [m.id, m])).values()].sort((a, b) => a.label.localeCompare(b.label));
    json(res, 200, { models: unique, count: unique.length, tier: 'free' });
  } catch (error) {
    json(res, 400, { error: error.message || 'Model discovery failed.' });
  }
};

