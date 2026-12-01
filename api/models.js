const { json, assertMethod, getConfig, upstream, readJson } = require('./_provider');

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
          if ((m.supportedGenerationMethods || []).includes('generateContent')) {
            models.push({ id: String(m.name || '').replace(/^models\//, ''), label: m.displayName || m.name });
          }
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
        for (const m of data.data || []) models.push({ id: m.id, label: m.display_name || m.id });
        afterId = data.has_more ? (data.last_id || '') : '';
        if (data.has_more && !afterId) break;
      } while (afterId);
    } else {
      const headers = { Authorization: `Bearer ${cfg.key}` };
      if (cfg.provider === 'openrouter') {
        headers['HTTP-Referer'] = 'https://vercel.app';
        headers['X-Title'] = 'AI Chat Desk';
      }
      const data = await readJson(await upstream(cfg.endpoint + '/models', { headers }));
      for (const m of (data.data || data.models || [])) {
        const id = m.id || m.name;
        if (id) models.push({ id, label: m.name && m.name !== id ? `${m.name} (${id})` : id });
      }
    }
    const unique = [...new Map(models.filter(m => m.id).map(m => [m.id, m])).values()]
      .sort((a, b) => a.label.localeCompare(b.label));
    json(res, 200, { models: unique, count: unique.length });
  } catch (error) {
    json(res, 400, { error: error.message || 'Model discovery failed.' });
  }
};
