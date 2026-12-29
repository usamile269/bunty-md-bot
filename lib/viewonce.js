'use strict';
/* BUNTY MD view-once: capture + auto-recover + .vv/.vv2
   Root causes fixed (2026-12-29, Ahmad screenshot: reply .vv -> "media nahi mila"):
   1. Capture only ran on messages.upsert type 'notify' — view-once arriving as
      'append' (own-device/history sync) was never cached.
   2. quotedId only looked at top-level extendedTextMessage — a .vv sent inside
      ephemeral/disappearing chat is wrapped, so stanzaId/quotedMessage were lost.
   3. capture() rejected fromMe messages, so replying to your own view-once failed.
   4. Quoted view-once nodes often have stripped/expired media keys — download must
      retry from the ORIGINAL cached message with reuploadRequest, not only the quote.
   5. sock.updateMediaMessage was passed unbound as reuploadRequest. */
const cache = new Map();    // key -> {buffer,kind,mimetype,caption,from,sender,ts}
const rawCache = new Map(); // key -> {msg,ts} original message for download retry
const sent = new Set();
const TTL = 60 * 60 * 1000;
const { FOOTER, withFooter } = require('./footer');
let downloaderOverride = null; // test hook only

function unwrap(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.viewOnceMessage) return unwrap(m.viewOnceMessage.message);
  if (m.viewOnceMessageV2) return unwrap(m.viewOnceMessageV2.message);
  if (m.viewOnceMessageV2Extension) return unwrap(m.viewOnceMessageV2Extension.message);
  if (m.ephemeralMessage) return unwrap(m.ephemeralMessage.message);
  if (m.deviceSentMessage) return unwrap(m.deviceSentMessage.message);
  if (m.documentWithCaptionMessage) return unwrap(m.documentWithCaptionMessage.message);
  if (m.editedMessage) return unwrap(m.editedMessage.message);
  return m;
}
function hasViewOnceWrapper(m) {
  if (!m || typeof m !== 'object') return false;
  if (m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension) return true;
  if (m.ephemeralMessage) return hasViewOnceWrapper(m.ephemeralMessage.message);
  if (m.deviceSentMessage) return hasViewOnceWrapper(m.deviceSentMessage.message);
  return false;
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
  if (hasViewOnceWrapper(m)) return true;
  const med = mediaOf(m);
  return !!(med && med.node.viewOnce);
}
function keysFor(chat, id) {
  const ks = [];
  if (chat && id) ks.push(chat + ':' + id);
  if (id) ks.push(String(id));
  return ks;
}
function prune(map) {
  const now = Date.now();
  for (const [k, v] of map) if (now - v.ts > TTL) map.delete(k);
  while (map.size > 400) map.delete(map.keys().next().value);
}
async function tryDownload(sock, msg) {
  const med = mediaOf(msg && msg.message);
  if (!med) return null;
  const baileys = require('@whiskeysockets/baileys');
  const downloadMediaMessage = downloaderOverride || baileys.downloadMediaMessage;
  const reuploadRequest = sock && typeof sock.updateMediaMessage === 'function'
    ? sock.updateMediaMessage.bind(sock) : undefined;
  const variants = [
    msg, // original exactly as received (best for reupload)
    { key: msg.key, message: unwrap(msg.message) },
  ];
  let lastErr = null;
  for (const v of variants) {
    try {
      const buffer = await downloadMediaMessage(v, 'buffer', {}, { reuploadRequest });
      if (buffer && buffer.length) {
        return { buffer: Buffer.from(buffer), kind: med.kind, mimetype: med.node.mimetype, caption: med.node.caption || '' };
      }
    } catch (e) { lastErr = e; }
  }
  // Last resort: direct content download from the media node itself.
  try {
    if (!downloaderOverride && typeof baileys.downloadContentFromMessage === 'function' && (med.node.directPath || med.node.url)) {
      const stream = await baileys.downloadContentFromMessage(med.node, med.kind);
      const chunks = [];
      for await (const c of stream) chunks.push(c);
      const buffer = Buffer.concat(chunks);
      if (buffer.length) return { buffer, kind: med.kind, mimetype: med.node.mimetype, caption: med.node.caption || '' };
    }
  } catch (e) { lastErr = e; }
  if (lastErr) console.error('[VV] download failed:', lastErr.message);
  return null;
}
async function capture(sock, msg) {
  try {
    if (!msg || !msg.key || !msg.key.id || !msg.message) return null;
    if (!isViewOnce(msg.message)) return null;
    const chat = msg.key.remoteJid;
    const ks = keysFor(chat, msg.key.id);
    for (const k of ks) if (cache.has(k)) return cache.get(k);
    // Keep the original message even if download fails now — .vv can retry
    // with reuploadRequest instead of relying on the stripped quoted node.
    for (const k of ks) rawCache.set(k, { msg, ts: Date.now() });
    prune(rawCache);
    const got = await tryDownload(sock, msg);
    if (!got) return null;
    const entry = { ...got, from: chat, sender: msg.key.participant || chat, ts: Date.now() };
    for (const k of ks) cache.set(k, entry);
    prune(cache);
    return entry;
  } catch (e) { console.error('[VV] capture failed:', e.message); return null; }
}
function payload(entry, caption) {
  const cap = withFooter(caption || entry.caption || '');
  if (entry.kind === 'image') return { image: entry.buffer, caption: cap };
  if (entry.kind === 'video') return { video: entry.buffer, caption: cap, mimetype: entry.mimetype || 'video/mp4' };
  return { audio: entry.buffer, mimetype: entry.mimetype || 'audio/ogg; codecs=opus', ptt: true, caption: cap };
}
async function autoRecover(sock, msg) {
  if (!msg || !msg.key || msg.key.fromMe) { await capture(sock, msg); return; }
  const entry = await capture(sock, msg);
  if (!entry) return;
  const key = 'auto:' + msg.key.id;
  if (sent.has(key)) return;
  sent.add(key);
  if (sent.size > 400) sent.delete(sent.values().next().value);
  const me = sock.user && sock.user.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : entry.from;
  try { await sock.sendMessage(me, payload(entry, '👁️ *View Once Recovered*')); } catch (e) {}
}
// Find contextInfo (stanzaId + quotedMessage) anywhere in the wrapper tree:
// ephemeralMessage / deviceSentMessage / viewOnce wrappers around the .vv text.
function findQuoted(m, depth) {
  if (!m || typeof m !== 'object' || (depth || 0) > 8) return null;
  for (const key of Object.keys(m)) {
    const v = m[key];
    if (!v || typeof v !== 'object') continue;
    if (v.contextInfo && (v.contextInfo.stanzaId || v.contextInfo.quotedMessage)) {
      return { id: v.contextInfo.stanzaId, quoted: v.contextInfo.quotedMessage, participant: v.contextInfo.participant };
    }
    const inner = v.message && typeof v.message === 'object' ? findQuoted(v.message, (depth || 0) + 1) : null;
    if (inner) return inner;
  }
  return null;
}
async function lookup(sock, from, id) {
  for (const k of keysFor(from, id)) if (cache.has(k)) return cache.get(k);
  for (const k of keysFor(from, id)) {
    const raw = rawCache.get(k);
    if (raw) {
      const entry = await capture(sock, raw.msg);
      if (entry) return entry;
    }
  }
  return null;
}
async function handleVV(name, sock, from, msg, ctx) {
  const q = findQuoted(msg.message) || {};
  let entry = q.id ? await lookup(sock, from, q.id) : null;
  if (!entry && q.quoted) {
    const me = sock.user && sock.user.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : null;
    const fakeMsg = {
      key: { remoteJid: from, id: q.id || 'vv', participant: q.participant, fromMe: !!me && q.participant === me },
      message: q.quoted,
    };
    entry = await capture(sock, fakeMsg);
    if (!entry) {
      const got = await tryDownload(sock, fakeMsg);
      if (got) entry = { ...got, from, ts: Date.now() };
    }
  }
  if (!entry) {
    // Latest captured view-once in this chat (buffer cache, then raw retry).
    let best = null;
    for (const e of cache.values()) if (e.from === from && Date.now() - e.ts < TTL && (!best || e.ts > best.ts)) best = e;
    entry = best;
    if (!entry) {
      let bestRaw = null;
      for (const r of rawCache.values()) {
        if (r.msg.key.remoteJid === from && Date.now() - r.ts < TTL && (!bestRaw || r.ts > bestRaw.ts)) bestRaw = r;
      }
      if (bestRaw) entry = await capture(sock, bestRaw.msg);
    }
  }
  if (!entry) return sock.sendMessage(from, { text: '❌ View-once media nahi mila. View-once photo/video par reply karke .vv likho.' + FOOTER }, { quoted: msg });
  if (name === 'vv2') {
    const me = sock.user && sock.user.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : from;
    await sock.sendMessage(me, payload(entry, '👁️ *View Once*'));
    return sock.sendMessage(from, { text: '✅ View-once tumhari chat mein bhej diya.' + FOOTER }, { quoted: msg });
  }
  return sock.sendMessage(from, payload(entry), { quoted: msg });
}
module.exports = {
  capture, autoRecover, handleVV, isViewOnce, unwrap, findQuoted,
  _test: { cache, rawCache, setDownloader: (fn) => { downloaderOverride = fn; } },
};
