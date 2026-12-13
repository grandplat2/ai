const { json, assertMethod, getConfig, upstream, readJson } = require('./_provider');

module.exports = async (req, res) => {
  if (!assertMethod(req, res)) return;
  try {
    const body = req.body || {};
    const cfg = getConfig(body);
    const model = String(body.model || '').trim();
    const allowedEfforts = ['none', 'default', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
    const effort = allowedEfforts.includes(String(body.reasoningEffort || '').toLowerCase()) ? String(body.reasoningEffort).toLowerCase() : 'high';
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
      const generationConfig = { maxOutputTokens: 4096 };
      if (/^gemini-(?:[34](?:[.-]|$)|robotics-er-2)/i.test(model)) generationConfig.thinkingConfig = { thinkingLevel: effort.toUpperCase() };
      const payload = { contents, generationConfig };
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

    const payload = { model, messages, temperature: Number.isFinite(Number(body.temperature)) ? Number(body.temperature) : 0.7 };
    if (['openai', 'openrouter', 'unorouter'].includes(cfg.provider)) payload.reasoning_effort = effort;
    if (cfg.provider === 'groq') {
      let groqEfforts = [];
      if (/^(?:qwen\/)?qwen3[.]8-27b$/i.test(model)) groqEfforts = ['none', 'default', 'low', 'medium', 'high'];
      else if (/^qwen\/qwen3(?:[./-]|$)/i.test(model)) groqEfforts = ['none', 'default'];
      else if (/^openai\/gpt-oss-(?:20b|120b)$/i.test(model)) groqEfforts = ['low', 'medium', 'high'];
      else if (/^(?:meta-models\/)?muse-spark-open$/i.test(model)) groqEfforts = ['low', 'medium', 'high', 'xhigh'];
      if (groqEfforts.includes(effort)) payload.reasoning_effort = effort;
    }
    if (cfg.provider === 'nvidia') {
      const nimModel = model.toLowerCase();
      if (nimModel.includes('nemotron-3.5-super-vl-120b-a12b') && ['none', 'low', 'high'].includes(effort)) payload.reasoning_effort = effort;
      else if (nimModel.includes('nemotron-3-ultra-550b-a55b') && ['none', 'medium', 'high'].includes(effort)) payload.reasoning_effort = effort;
      else if (nimModel.includes('kimi-k3.1-pro') && ['low', 'high', 'max'].includes(effort)) payload.reasoning_effort = effort;
      else if (nimModel.includes('glm-5.3-flash') && ['low', 'high', 'max'].includes(effort)) payload.reasoning_effort = effort;
      else if (nimModel.includes('minimax-m3.1-flash') && ['low', 'medium', 'high', 'xhigh', 'max'].includes(effort)) payload.reasoning_effort = effort;
      else if (nimModel.includes('thinkingmachines/inkling-2-') && ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].includes(effort)) payload.reasoning_effort = effort;
      else if (nimModel.includes('mistral-large-4-1t-a52b') && ['low', 'medium', 'high'].includes(effort)) payload.reasoning_effort = effort;
      else if ((nimModel.includes('gemma-4-26b-a4b-it') || nimModel.includes('gemma-4-31b-it')) && ['none', 'high'].includes(effort)) payload.chat_template_kwargs = { enable_thinking: effort !== 'none' };
    }
    response = await upstream(cfg.endpoint + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify(payload)
    });
    const data = await readJson(response);
    const content = data.choices?.[0]?.message?.content;
    const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map(x => x.text || '').join('') : '';
    json(res, 200, { text: text || '(No text response)' });
  } catch (error) {
    json(res, 400, { error: error.message || 'Chat request failed.' });
  }
};
