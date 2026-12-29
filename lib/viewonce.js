'use strict';
/* BUNTY MD view-once: capture + auto-recover + .vv/.vv2 */
const cache = new Map(); // stanzaId -> {buffer,kind,mimetype,caption,from,sender,ts}
const sent = new Set();
const TTL = 30 * 60 * 1000;
const { FOOTER, withFooter } = require('./footer');

function unwrap(m) {
  if (!m) return null;
  if (m.viewOnceMessage) return unwrap(m.viewOnceMessage.message);
  if (m.viewOnceMessageV2) return unwrap(m.viewOnceMessageV2.message);
  if (m.viewOnceMessageV2Extension) return unwrap(m.viewOnceMessageV2Extension.message);
  if (m.ephemeralMessage) return unwrap(m.ephemeralMessage.message);
  if (m.deviceSentMessage) return unwrap(m.deviceSentMessage.message);
  return m;
}
function mediaOf(m) {
  const u = unwrap(m);
  if (!u) return null;
  if (u.imageMessage) return { kind: 'image', node: u.imageMessage };
  if (u.videoMessage) return { kind: 'video', node: u.videoMessage };
  if (u.audioMessage) return { kind: 'audio', node: u.audioMessage };
  return null;
}
function isViewOnce(m) {
  if (!m) return false;
  if (m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension) return true;
  const u = unwrap(m);
  const med = mediaOf(m);
  return !!(med && med.node.viewOnce);
}
async function download(sock, msg) {
  const med = mediaOf(msg.message);
  if (!med) return null;
  const { downloadMediaMessage } = require('@whiskeysockets/baileys');
  const fake = { key: msg.key, message: unwrap(msg.message) };
  const buffer = await downloadMediaMessage(fake, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage });
  if (!buffer || !buffer.length) return null;
  return { buffer, kind: med.kind, mimetype: med.node.mimetype, caption: med.node.caption || '' };
}
async function capture(sock, msg) {
  try {
    if (!msg || !msg.key || msg.key.fromMe) return null;
    if (!isViewOnce(msg.message)) return null;
    const id = msg.key.id;
    if (cache.has(id)) return cache.get(id);
    const got = await download(sock, msg);
    if (!got) return null;
    const entry = { ...got, from: msg.key.remoteJid, sender: msg.key.participant || msg.key.remoteJid, ts: Date.now() };
    cache.set(id, entry);
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    return entry;
  } catch (e) { return null; }
}
function payload(entry, caption) {
  const cap = withFooter(caption || entry.caption || '');
  if (entry.kind === 'image') return { image: entry.buffer, caption: cap };
  if (entry.kind === 'video') return { video: entry.buffer, caption: cap, mimetype: entry.mimetype || 'video/mp4' };
  return { audio: entry.buffer, mimetype: entry.mimetype || 'audio/ogg; codecs=opus', ptt: true, caption: cap };
}
async function autoRecover(sock, msg) {
  const entry = await capture(sock, msg);
  if (!entry) return;
  const key = 'auto:' + msg.key.id;
  if (sent.has(key)) return;
  sent.add(key);
  const me = sock.user && sock.user.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : entry.from;
  try { await sock.sendMessage(me, payload(entry, '👁️ *View Once Recovered*')); } catch (e) {}
}
function quotedId(msg) {
  const m = msg.message || {};
  const ext = m.extendedTextMessage || m.imageMessage || m.videoMessage || {};
  const ci = ext.contextInfo || {};
  return { id: ci.stanzaId, quoted: ci.quotedMessage, participant: ci.participant };
}
async function handleVV(name, sock, from, msg, ctx) {
  const { id, quoted, participant } = quotedId(msg);
  let entry = id ? cache.get(id) : null;
  if (!entry && quoted) {
    const fakeMsg = { key: { remoteJid: from, id: id || 'vv', participant }, message: quoted };
    entry = await capture(sock, fakeMsg);
    if (!entry) { try { const got = await download(sock, fakeMsg); if (got) entry = { ...got, from, ts: Date.now() }; } catch (e) {} }
  }
  if (!entry) {
    // latest captured in this chat
    let best = null;
    for (const e of cache.values()) if (e.from === from && Date.now() - e.ts < TTL && (!best || e.ts > best.ts)) best = e;
    entry = best;
  }
  if (!entry) return sock.sendMessage(from, { text: '❌ View-once media nahi mila. View-once photo/video par reply karke .vv likho.' + FOOTER }, { quoted: msg });
  if (name === 'vv2') {
    const me = sock.user && sock.user.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : from;
    await sock.sendMessage(me, payload(entry, '👁️ *View Once*'));
    return sock.sendMessage(from, { text: '✅ View-once tumhari chat mein bhej diya.' + FOOTER }, { quoted: msg });
  }
  return sock.sendMessage(from, payload(entry), { quoted: msg });
}
module.exports = { capture, autoRecover, handleVV, isViewOnce };
