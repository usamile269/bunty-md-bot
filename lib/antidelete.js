'use strict';
/* BUNTY MD — Anti-Delete proper.
   Purana legacy bug: config lib/data/antidelete.json mein save hota tha lekin
   folder exist hi nahi karta tha (save silent fail), aur media stream ko
   writeFile karne ki koshish hoti thi — is liye .antidelete on karne se
   kuch nahi hota tha.
   Ab: setting botData (Mongo) mein per-session, mode same/private/inbox,
   message text + media buffer receive-time par capture, delete (protocol
   REVOKE) par mode ke hisab se resend.
   Modes: same = usi chat mein, private/inbox = apni DM (inbox) mein. */
const { FOOTER, withFooter } = require('./footer');

const store = new Map(); // session:chat:id -> entry
const TTL = 6 * 60 * 60 * 1000;
const MAX_ENTRIES = 600;
const MAX_MEDIA = 16 * 1024 * 1024;
let downloaderOverride = null; // test hook

const MODES = ['same', 'private', 'inbox'];
function normMode(m) {
  m = String(m || '').toLowerCase();
  if (m === 'same' || m === 'chat' || m === 'group') return 'same';
  if (m === 'inbox' || m === 'dm' || m === 'own') return 'inbox';
  return 'private';
}
function getSettings(botData, userId) {
  if (!botData) return { enabled: false, mode: 'private' };
  botData.antiDelete = botData.antiDelete || {};
  let s = botData.antiDelete[userId];
  if (typeof s === 'boolean') s = { enabled: s, mode: 'private' }; // legacy migrate
  if (!s || typeof s !== 'object') s = { enabled: false, mode: 'private' };
  s.enabled = !!s.enabled;
  s.mode = normMode(s.mode);
  botData.antiDelete[userId] = s;
  return s;
}
const WRAPPERS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2',
  'viewOnceMessageV2Extension', 'deviceSentMessage', 'documentWithCaptionMessage', 'editedMessage'];
function unwrap(m) {
  let cur = m;
  for (let i = 0; i < 10 && cur && typeof cur === 'object'; i++) {
    const w = WRAPPERS.find((k) => cur[k] && cur[k].message);
    if (!w) return cur;
    cur = cur[w].message;
  }
  return cur || null;
}
function extract(msg) {
  const u = unwrap(msg && msg.message);
  if (!u) return null;
  if (u.protocolMessage || u.reactionMessage || u.senderKeyDistributionMessage) return null;
  const mediaKinds = [['imageMessage', 'image'], ['videoMessage', 'video'],
    ['audioMessage', 'audio'], ['stickerMessage', 'sticker'], ['documentMessage', 'document']];
  for (const [key, kind] of mediaKinds) {
    if (u[key]) return { kind, node: u[key], text: u[key].caption || '', mimetype: u[key].mimetype || '',
      fileName: u[key].fileName || '', ptt: !!u[key].ptt };
  }
  const text = u.conversation || (u.extendedTextMessage && u.extendedTextMessage.text) || '';
  if (text) return { kind: 'text', text };
  if (u.locationMessage) return { kind: 'text', text: `📍 Location: ${u.locationMessage.degreesLatitude}, ${u.locationMessage.degreesLongitude}` };
  if (u.contactMessage) return { kind: 'text', text: `👤 Contact: ${u.contactMessage.displayName || ''}` };
  if (u.pollCreationMessage || u.pollCreationMessageV3) {
    const p = u.pollCreationMessage || u.pollCreationMessageV3;
    return { kind: 'text', text: `📊 Poll: ${p.name || ''}` };
  }
  return null;
}
function prune() {
  const now = Date.now();
  for (const [k, v] of store) if (now - v.ts > TTL) store.delete(k);
  while (store.size > MAX_ENTRIES) store.delete(store.keys().next().value);
}
async function downloadMedia(sock, msg, info) {
  if (downloaderOverride) return downloaderOverride(msg, info);
  const baileys = require('@whiskeysockets/baileys');
  const node = info.node;
  if (node && (node.url || node.directPath) && node.mediaKey
      && typeof baileys.downloadContentFromMessage === 'function') {
    const stream = await baileys.downloadContentFromMessage(node, info.kind);
    const chunks = []; let size = 0;
    for await (const c of stream) { size += c.length; if (size > MAX_MEDIA) throw new Error('media too large'); chunks.push(Buffer.from(c)); }
    return Buffer.concat(chunks);
  }
  const reuploadRequest = sock && typeof sock.updateMediaMessage === 'function'
    ? sock.updateMediaMessage.bind(sock) : undefined;
  const buf = await baileys.downloadMediaMessage(
    { key: msg.key, message: unwrap(msg.message) }, 'buffer', {}, { reuploadRequest });
  if (buf && buf.length > MAX_MEDIA) throw new Error('media too large');
  return buf;
}
/* Capture at receive time. Text sync store, media buffer async attach.
   opts: {userId, botData} — enabled check per session. */
function storeMessage(sock, msg, opts) {
  try {
    opts = opts || {};
    if (!msg || !msg.key || !msg.key.id || !msg.key.remoteJid) return Promise.resolve(null);
    const chat = msg.key.remoteJid;
    if (chat === 'status@broadcast' || chat.endsWith('@newsletter')) return Promise.resolve(null);
    if (opts.botData && opts.userId && !getSettings(opts.botData, opts.userId).enabled) return Promise.resolve(null);
    const info = extract(msg);
    if (!info) return Promise.resolve(null);
    const entry = {
      id: msg.key.id, chat, sender: msg.key.participant || chat,
      fromMe: !!msg.key.fromMe, kind: info.kind, text: info.text || '',
      mimetype: info.mimetype || '', fileName: info.fileName || '', ptt: !!info.ptt,
      buffer: null, ts: Date.now(),
    };
    const key = `${opts.userId || ''}:${chat}:${msg.key.id}`;
    store.set(key, entry);
    store.set(`${opts.userId || ''}:${msg.key.id}`, entry);
    prune();
    if (info.kind === 'text') return Promise.resolve(entry);
    return downloadMedia(sock, msg, info)
      .then((buf) => { if (buf && buf.length) entry.buffer = Buffer.from(buf); return entry; })
      .catch((e) => { console.error('[ANTIDELETE] media capture failed:', e.message); return entry; });
  } catch (e) { console.error('[ANTIDELETE] store failed:', e.message); return Promise.resolve(null); }
}
function isRevocation(msg) {
  const u = unwrap(msg && msg.message);
  const p = (u && u.protocolMessage) || (msg && msg.message && msg.message.protocolMessage);
  return !!(p && (p.type === 0 || p.type === 'REVOKE') && p.key && p.key.id);
}
async function handleRevocation(sock, msg, opts) {
  try {
    opts = opts || {};
    const settings = opts.botData && opts.userId ? getSettings(opts.botData, opts.userId) : { enabled: true, mode: 'private' };
    if (!settings.enabled) return false;
    const u = unwrap(msg.message);
    const proto = (u && u.protocolMessage) || msg.message.protocolMessage;
    if (!proto || !proto.key || !proto.key.id) return false;
    const chat = msg.key.remoteJid;
    const entry = store.get(`${opts.userId || ''}:${chat}:${proto.key.id}`)
      || store.get(`${opts.userId || ''}:${proto.key.id}`);
    if (!entry) { console.log('[ANTIDELETE] deleted message cache mein nahi mila:', proto.key.id); return false; }
    const me = sock.user && sock.user.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : null;
    const deletedBy = msg.key.participant || chat;
    if (msg.key.fromMe || (me && deletedBy === me)) return false; // apna delete ignore
    const dest = settings.mode === 'same' ? chat : (me || chat);
    const senderNum = String(entry.sender).split('@')[0];
    const head = `🗑️ *ANTI-DELETE*\n👤 Sender: @${senderNum}\n🗑️ Deleted by: @${String(deletedBy).split('@')[0]}\n📂 Type: ${entry.kind}`;
    const mentions = [entry.sender, deletedBy].filter((j) => j && j.includes('@'));
    console.log(`[ANTIDELETE] resend mode=${settings.mode} kind=${entry.kind} chat=${chat}`);
    if (entry.buffer && entry.kind !== 'text') {
      const caption = withFooter(head + (entry.text ? `\n\n${entry.text}` : ''));
      let payload;
      if (entry.kind === 'image') payload = { image: entry.buffer, caption, mentions };
      else if (entry.kind === 'video') payload = { video: entry.buffer, caption, mimetype: entry.mimetype || 'video/mp4', mentions };
      else if (entry.kind === 'audio') payload = { audio: entry.buffer, mimetype: entry.mimetype || 'audio/ogg; codecs=opus', ptt: entry.ptt, caption, mentions };
      else if (entry.kind === 'sticker') payload = { sticker: entry.buffer };
      else payload = { document: entry.buffer, mimetype: entry.mimetype || 'application/octet-stream', fileName: entry.fileName || 'deleted-file', caption, mentions };
      await sock.sendMessage(dest, payload);
      if (entry.kind === 'sticker') await sock.sendMessage(dest, { text: withFooter(head), mentions });
    } else {
      await sock.sendMessage(dest, { text: withFooter(head + (entry.text ? `\n\n📝 ${entry.text}` : '\n\n(media capture nahi ho saka)')), mentions });
    }
    store.delete(`${opts.userId || ''}:${chat}:${proto.key.id}`);
    store.delete(`${opts.userId || ''}:${proto.key.id}`);
    return true;
  } catch (e) { console.error('[ANTIDELETE] resend failed:', e.message); return false; }
}
async function handleCommand(sock, from, msg, isOwner, botData, saveBotData, userId, args) {
  const s = getSettings(botData, userId);
  const a = (args || []).map((x) => String(x).toLowerCase());
  const send = (text) => sock.sendMessage(from, { text: withFooter(text) }, { quoted: msg });
  if (!a.length || a[0] === 'status') {
    return send(`🗑️ *ANTI-DELETE*\nStatus: ${s.enabled ? '✅ ON' : '❌ OFF'}\nMode: *${s.mode}*\n\n` +
      `.antidelete on — enable\n.antidelete off — disable\n` +
      `.antidelete same — deleted msg usi chat mein\n` +
      `.antidelete private — deleted msg tumhari DM mein\n` +
      `.antidelete inbox — deleted msg tumhare inbox (DM) mein`);
  }
  if (!isOwner) return send('❌ Only the bot owner can use this command.');
  if (a[0] === 'on') { s.enabled = true; if (a[1] && MODES.includes(a[1])) s.mode = normMode(a[1]); }
  else if (a[0] === 'off') s.enabled = false;
  else if (MODES.includes(a[0])) { s.mode = normMode(a[0]); s.enabled = true; }
  else return send('❌ Usage: .antidelete on/off/same/private/inbox');
  if (saveBotData) saveBotData();
  return send(`🗑️ Anti-Delete *${s.enabled ? 'ON ✅' : 'OFF ❌'}* — mode: *${s.mode}*` +
    (s.enabled ? '\nAb jo message delete hoga, wo wapas bhej diya jayega.' : ''));
}
/* .delpath private = deleted msg inbox/own chat mein
   .delpath same    = deleted msg usi chat mein
   .delpath inbox   = private jaisa hi (own DM) */
async function handleDelpath(sock, from, msg, isOwner, botData, saveBotData, userId, args) {
  const s = getSettings(botData, userId);
  const a = (args || []).map((x) => String(x).toLowerCase());
  const send = (text) => sock.sendMessage(from, { text: withFooter(text) }, { quoted: msg });
  if (!a.length || a[0] === 'status') {
    return send(`🗑️ *DELPATH* — deleted message kahan aaye\n` +
      `Anti-Delete: ${s.enabled ? '✅ ON' : '❌ OFF'} • Path: *${s.mode}*\n\n` +
      `.delpath private — deleted inbox/own chat mein\n` +
      `.delpath same — deleted usi chat mein\n` +
      `.delpath inbox — deleted inbox (DM) mein`);
  }
  if (!isOwner) return send('❌ Only the bot owner can use this command.');
  if (!MODES.includes(a[0])) return send('❌ Usage: .delpath private / .delpath same / .delpath inbox');
  s.mode = normMode(a[0]);
  s.enabled = true; // path set karna matlab antidelete on
  if (saveBotData) saveBotData();
  return send(s.mode === 'same'
    ? '🗑️ Delpath *same* ✅ — Anti-Delete ON, deleted message usi chat mein aayega.'
    : `🗑️ Delpath *${s.mode}* ✅ — Anti-Delete ON, deleted message tumhare inbox/own chat mein aayega.`);
}
module.exports = {
  handleCommand, handleDelpath, storeMessage, handleRevocation, isRevocation, getSettings, extract,
  _test: { store, setDownloader: (fn) => { downloaderOverride = fn; } },
};
