'use strict';
/* BUNTY MD — AI: Groq first (retry on 429/5xx/timeout), Pollinations
   text fallback if Groq fails OR no key. Key only from GROQ_API_KEY env.
   "AI busy" sirf tab jab dono fail hon — wajah log mein saaf likhti hai. */
const axios = require('axios');
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const POLLINATIONS_URL = 'https://text.pollinations.ai/';
const MODELS = [...new Set([process.env.GROQ_MODEL, 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-20b'].filter(Boolean))];
const MODEL = MODELS[0];
const NO_KEY = '🤖 AI setup pending hai — Railway Variables mein GROQ_API_KEY dalo, phir .ai chalega.';
const DEFAULT_SYSTEM = 'You are BUNTY MD AI, a helpful assistant. Reply in the same language as the user (Roman Urdu if user writes Roman Urdu).';
const sleep = ms => new Promise(r => setTimeout(r, ms));

function errInfo(e) {
  const status = e && e.response && e.response.status;
  const detail = e && e.response && e.response.data
    && ((e.response.data.error && e.response.data.error.message) || e.response.data.message);
  return [status ? `HTTP ${status}` : '', detail || (e && e.message) || 'unknown'].filter(Boolean).join(' ');
}
function retryable(e) {
  const s = e && e.response && e.response.status;
  return !s || s === 408 || s === 429 || s >= 500;
}

async function groqOnce(prompt, system, key, model) {
  const r = await axios.post(GROQ_URL, {
    model: model || MODEL,
    messages: [
      { role: 'system', content: system || DEFAULT_SYSTEM },
      { role: 'user', content: String(prompt) },
    ],
    max_tokens: 1024,
    temperature: 0.7,
  }, { timeout: 20000, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' } });
  const ans = r.data && r.data.choices && r.data.choices[0] && r.data.choices[0].message && r.data.choices[0].message.content;
  if (!ans || !String(ans).trim()) throw new Error('Groq empty response');
  return String(ans).trim();
}

async function pollinationsChat(prompt, system) {
  const full = `${system || DEFAULT_SYSTEM}\n\nUser: ${String(prompt)}`;
  const r = await axios.get(POLLINATIONS_URL + encodeURIComponent(full), {
    timeout: 30000, params: { model: 'openai' }, responseType: 'text',
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  const ans = typeof r.data === 'string' ? r.data.trim() : '';
  if (!ans || /404 Not Found|Free limit reached/i.test(ans)) throw new Error('Pollinations empty/limit response');
  return ans;
}

async function groqChat(prompt, system) {
  const key = String(process.env.GROQ_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  let groqErr = null;
  if (key) {
    // Direct Groq API. 404 = model band/ghalat -> agla model foran try karo.
    // 429/5xx/timeout par same model retry, 401 par ruk jao (key ghalat).
    outer: for (const model of MODELS) {
      for (let attempt = 1; attempt <= 3; attempt++) {
        try { const ans = await groqOnce(prompt, system, key, model); console.log(`[AI] Groq OK model=${model}`); return ans; }
        catch (e) {
          groqErr = e;
          const status = e && e.response && e.response.status;
          console.error(`[AI] Groq model=${model} attempt ${attempt}/3 failed: ${errInfo(e)}`);
          if (status === 404 || status === 400) continue outer;
          if (!retryable(e) || attempt === 3) break outer;
          await sleep(attempt * 800);
        }
      }
    }
  } else {
    console.error('[AI] GROQ_API_KEY not set — Pollinations fallback use ho raha hai');
  }
  try {
    const ans = await pollinationsChat(prompt, system);
    console.log('[AI] Pollinations fallback se jawab mila');
    return ans;
  } catch (e) {
    console.error(`[AI] Pollinations fallback bhi fail: ${errInfo(e)}`);
    const err = new Error(`AI all failed — Groq: ${key ? errInfo(groqErr) : 'no key'}; Pollinations: ${errInfo(e)}`);
    err.code = 'AI_ALL_FAILED';
    throw err;
  }
}
module.exports = { groqChat, pollinationsChat, NO_KEY, MODEL, MODELS };
