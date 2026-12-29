'use strict';
/* BUNTY MD — Anti-Call proper: call offer reject + caller ko message.
   Setting botData.antiCall[userId] = {enabled, message} (Mongo save).
   Legacy boolean migrate hota hai. Ek caller ko 60s mein ek hi msg. */
const { withFooter } = require('./footer');
const DEFAULT_MSG = "⚠️ *ANTI-CALL:* I don't accept calls. Please send a message instead.";
const lastMsg = new Map(); // userId:caller -> ts

function getSettings(botData, userId) {
  if (!botData) return { enabled: false, message: DEFAULT_MSG };
  botData.antiCall = botData.antiCall || {};
  let s = botData.antiCall[userId];
  if (typeof s === 'boolean') s = { enabled: s, message: DEFAULT_MSG };
  if (!s || typeof s !== 'object') s = { enabled: false, message: DEFAULT_MSG };
  s.enabled = !!s.enabled;
  if (!s.message) s.message = DEFAULT_MSG;
  botData.antiCall[userId] = s;
  return s;
}
async function handleCalls(sock, calls, botData, userId) {
  const s = getSettings(botData, userId);
  if (!s.enabled) return 0;
  let rejected = 0;
  for (const call of calls || []) {
    if (!call || call.status !== 'offer' || !call.from) continue;
    try {
      if (typeof sock.rejectCall === 'function') await sock.rejectCall(call.id, call.from);
      rejected++;
      console.log('[ANTICALL] call rejected:', String(call.from).split('@')[0]);
      const key = `${userId}:${call.from}`;
      if (Date.now() - (lastMsg.get(key) || 0) > 60000) {
        lastMsg.set(key, Date.now());
        await sock.sendMessage(call.from, { text: withFooter(s.message) });
      }
    } catch (e) { console.error('[ANTICALL] reject failed:', e.message); }
  }
  return rejected;
}
async function handleCommand(sock, from, msg, isOwner, botData, saveBotData, userId, args) {
  const s = getSettings(botData, userId);
  const a = args || [];
  const send = (text) => sock.sendMessage(from, { text: withFooter(text) }, { quoted: msg });
  if (!a.length || String(a[0]).toLowerCase() === 'status') {
    return send(`📞 *ANTI-CALL*\nStatus: ${s.enabled ? '✅ ON' : '❌ OFF'}\nMessage: ${s.message}\n\n` +
      `.anticall on — enable (call reject + msg)\n.anticall off — disable\n.anticall msg <text> — custom message`);
  }
  if (!isOwner) return send('❌ Only the bot owner can use this command.');
  const action = String(a[0]).toLowerCase();
  if (action === 'on') s.enabled = true;
  else if (action === 'off') s.enabled = false;
  else if (action === 'msg' || action === 'message') {
    const text = a.slice(1).join(' ').trim();
    if (!text) return send('❌ Usage: .anticall msg <text>');
    s.message = text;
  } else if (action === 'reset') s.message = DEFAULT_MSG;
  else return send('❌ Usage: .anticall on/off/msg <text>');
  if (saveBotData) saveBotData();
  return send(`📞 Anti-Call *${s.enabled ? 'ON ✅' : 'OFF ❌'}*` +
    (s.enabled ? '\nAb call aayegi to reject ho jayegi aur caller ko message jayega.' : ''));
}
module.exports = { handleCommand, handleCalls, getSettings, DEFAULT_MSG };
