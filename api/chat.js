const { json, assertMethod, getConfig, upstream, readJson } = require('./_provider');

module.exports = async (req, res) => {
  if (!assertMethod(req, res)) return;
  try {
    const body = req.body || {};
    const cfg = getConfig(body);
    const model = String(body.model || '').trim();
    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (!model) throw new Error('Select a model before sending a message.');
    if (!messages.length || messages.length > 100) throw new Error('Message history is empty or too long.');

    let response;
    if (cfg.kind === 'gemini') {
      const system = messages.filter(m => m.role === 'system').map(m => String(m.content || '')).join('\n');
      const contents = messages.filter(m => m.role !== 'system').map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.content || '') }]
      }));
      const url = new URL(`${cfg.endpoint}/v1beta/models/${encodeURIComponent(model)}:generateContent`);
      url.searchParams.set('key', cfg.key);
      const payload = { contents, generationConfig: { maxOutputTokens: 4096 } };
      if (system) payload.systemInstruction = { parts: [{ text: system }] };
      response = await upstream(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await readJson(response);
      const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
      return json(res, 200, { text: text || '(No text response)' });
    }

    if (cfg.kind === 'anthropic') {
      const system = messages.filter(m => m.role === 'system').map(m => String(m.content || '')).join('\n');
      const msgs = messages.filter(m => m.role !== 'system').map(m => ({ role: m.role, content: String(m.content || '') }));
      response = await upstream(cfg.endpoint + '/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model, max_tokens: 4096, system, messages: msgs })
      });
      const data = await readJson(response);
      const text = (data.content || []).filter(x => x.type === 'text').map(x => x.text).join('\n');
      return json(res, 200, { text: text || '(No text response)' });
    }

    response = await upstream(cfg.endpoint + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({ model, messages, temperature: Number.isFinite(Number(body.temperature)) ? Number(body.temperature) : 0.7 })
    });
    const data = await readJson(response);
    const content = data.choices?.[0]?.message?.content;
    const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map(x => x.text || '').join('') : '';
    json(res, 200, { text: text || '(No text response)' });
  } catch (error) {
    json(res, 400, { error: error.message || 'Chat request failed.' });
  }
};
