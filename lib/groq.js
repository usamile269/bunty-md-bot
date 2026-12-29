'use strict';
/* BUNTY MD — Groq AI (key only from GROQ_API_KEY env, never hardcoded) */
const axios = require('axios');
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
const NO_KEY = '🤖 AI setup pending hai — Railway Variables mein GROQ_API_KEY dalo, phir .ai chalega.';

async function groqChat(prompt, system) {
  const key = process.env.GROQ_API_KEY || '';
  if (!key) { const e = new Error('GROQ_API_KEY not set'); e.code = 'NO_GROQ_KEY'; throw e; }
  const r = await axios.post(GROQ_URL, {
    model: MODEL,
    messages: [
      { role: 'system', content: system || 'You are BUNTY MD AI, a helpful assistant. Reply in the same language as the user (Roman Urdu if user writes Roman Urdu).' },
      { role: 'user', content: String(prompt) },
    ],
    max_tokens: 1024,
    temperature: 0.7,
  }, { timeout: 45000, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' } });
  const ans = r.data && r.data.choices && r.data.choices[0] && r.data.choices[0].message && r.data.choices[0].message.content;
  if (!ans) throw new Error('Groq empty response');
  return String(ans).trim();
}
module.exports = { groqChat, NO_KEY, MODEL };
