'use strict';
/* ALI KING MD — owner-only ALI KING MD channel auto follow + auto react.
   Sirf owner number (OWNER_NUMBER) connected ho to follow/react hota hai.
   Doosre numbers par kuch nahi hota — forced all-numbers kabhi nahi. */
const CHANNEL_NAME = 'ALI KING MD';
const CHANNEL_INVITE_CODE = '0029VbAEVZrKAwEeuzLiwx05';
const CHANNEL_LINK = 'https://whatsapp.com/channel/' + CHANNEL_INVITE_CODE;
const EMOJIS = ['❤️', '🔥', '👑', '🚩', '🫀'];
const reacted = new Set();
let resolvedJid = null; // runtime par resolve hua channel JID cache
let resolvingJid = null; // parallel resolve calls ek hi request share karein

// CHANNEL_JID env override har format mein aa sakta hai: pura JID, sirf
// number, channel invite link, ya spaces/quotes ke saath. Sab normalize
// karo; env na ho ya ghalat ho to CHANNEL_LINK ke invite code se runtime
// par JID resolve hota hai — koi purana hardcoded JID fallback nahi hai.
function normalizeChannelJid(raw) {
  const value = String(raw == null ? '' : raw).trim().replace(/^["']|["']$/g, '').trim();
  if (!value) return {};
  const link = value.match(/whatsapp\.com\/channel\/([A-Za-z0-9]+)/);
  if (link) return { invite: link[1] };
  const local = value.split('@')[0].replace(/\D/g, '');
  // Channel IDs lambe hote hain (120363...). Chhota number = ghalat env.
  if (local.length >= 15) return { jid: local + '@newsletter' };
  return { invalid: value };
}

const envChannel = normalizeChannelJid(process.env.CHANNEL_JID);
if (envChannel.invalid) {
  console.error('[CHANNEL] CHANNEL_JID env ghalat hai ("' + envChannel.invalid + '"), ' + CHANNEL_LINK + ' se JID resolve hoga');
}
// Sirf env se mila JID; warna null (runtime resolve lazmi hai).
const CHANNEL_JID = envChannel.jid || null;

// Kisi bhi string se channel JID nikalo. WhatsApp response kabhi binary
// prefix ke saath aata hai (masalan "z12036343...") jis se Baileys ke
// andar JSON.parse fail ho jata hai — lekin JID digits error message /
// raw string mein maujood hote hain, wahan se regex se nikal lo.
function jidFromString(value) {
  if (value == null) return null;
  let text;
  try {
    text = Buffer.isBuffer(value) ? value.toString('utf-8') : String(value);
  } catch (e) { return null; }
  const match = text.match(/120363\d{9,}/);
  return match ? match[0] + '@newsletter' : null;
}

// Metadata response ki har known shape se channel JID nikalo:
// {id}, {result:{id}}, {newsletter:{id}}, {jid}, bare number string,
// ya binary-prefix wali string jismein JID digits chhupe hon.
function extractJid(md) {
  if (!md) return null;
  const fromString = jidFromString(md);
  if (fromString) return fromString;
  if (typeof md !== 'object') return null;
  const candidates = [md.id, md.jid, md.result && md.result.id,
    md.newsletter && md.newsletter.id, md.data && md.data.id];
  for (const c of candidates) {
    const norm = normalizeChannelJid(c);
    if (norm.jid) return norm.jid;
    const fromCandidate = jidFromString(c);
    if (fromCandidate) return fromCandidate;
  }
  // Aakhri koshish: poora object stringify karke digits dhoondo.
  try { return jidFromString(JSON.stringify(md)); } catch (e) { return null; }
}

// Fallback: Baileys newsletterMetadata andar se w:mex query bhejta hai;
// agar wo helper fail ho (purana build / response shape change) to wahi
// query raw sock.query se bhej kar result JSON mein JID dhoondo.
async function resolveViaRawQuery(sock, invite) {
  if (!sock || typeof sock.query !== 'function') throw new Error('sock.query available nahi');
  const tag = typeof sock.generateMessageTag === 'function'
    ? sock.generateMessageTag() : String(Date.now());
  const variables = {
    fetch_creation_time: true, fetch_full_image: true,
    fetch_viewer_metadata: true, input: { key: invite, type: 'INVITE' },
  };
  const result = await sock.query({
    tag: 'iq',
    attrs: { id: tag, type: 'get', to: 's.whatsapp.net', xmlns: 'w:mex' },
    content: [{
      tag: 'query', attrs: { query_id: '6563316087068696' },
      content: Buffer.from(JSON.stringify({ variables }), 'utf-8'),
    }],
  });
  const child = result && Array.isArray(result.content)
    ? result.content.find(c => c && c.tag === 'result') : null;
  if (!child || !child.content) throw new Error('raw mex result khaali');
  const rawText = Buffer.from(child.content).toString('utf-8');
  let data;
  try {
    data = JSON.parse(rawText);
  } catch (e) {
    // Binary prefix ki wajah se JSON toot sakta hai — JID digits raw
    // text se hi nikal lo, warna asal error aage bhejo.
    const jid = jidFromString(rawText) || jidFromString(e && e.message);
    if (jid) return jid;
    throw e;
  }
  if (data.errors && data.errors.length) {
    throw new Error('mex error: ' + data.errors.map(e => e.message).join(', '));
  }
  const node = data.data && (data.data.xwa2_newsletter || data.data);
  const jid = extractJid(node) || extractJid(node && node.result);
  if (!jid) throw new Error('raw mex response mein channel JID nahi mila');
  return jid;
}

async function resolveChannelJid(sock) {
  if (resolvedJid) return resolvedJid;
  if (envChannel.jid) { resolvedJid = envChannel.jid; return resolvedJid; }
  if (resolvingJid) return resolvingJid;
  if (!sock) { console.error('[CHANNEL] resolve skip: sock nahi hai'); return null; }
  const invite = envChannel.invite || CHANNEL_INVITE_CODE;
  resolvingJid = (async () => {
    const errors = [];
    // 1) Baileys helper — signature newsletterMetadata(type, key),
    //    type 'invite' | 'jid' (7.2.0 / rc10 dono same).
    if (typeof sock.newsletterMetadata === 'function') {
      try {
        const md = await sock.newsletterMetadata('invite', invite);
        const jid = extractJid(md);
        if (jid) {
          resolvedJid = jid;
          console.log('[CHANNEL] channel invite link se JID resolve hua:', resolvedJid);
          return resolvedJid;
        }
        errors.push('newsletterMetadata: response mein JID nahi (' +
          JSON.stringify(md && Object.keys(md)) + ')');
      } catch (e) {
        // Baileys JSON.parse error mein hi JID digits hote hain
        // ("z12036343..." is not valid JSON) — wahan se JID bana lo.
        const jid = jidFromString(e && e.message) || jidFromString(e && e.stack);
        if (jid) {
          resolvedJid = jid;
          console.log('[CHANNEL] newsletterMetadata error se JID extract hua:', resolvedJid);
          return resolvedJid;
        }
        errors.push('newsletterMetadata: ' + (e && e.message));
      }
    } else errors.push('newsletterMetadata function nahi hai socket par');
    // 2) Raw w:mex query fallback.
    try {
      resolvedJid = await resolveViaRawQuery(sock, invite);
      console.log('[CHANNEL] raw query se channel JID resolve hua:', resolvedJid);
      return resolvedJid;
    } catch (e) {
      const jid = jidFromString(e && e.message) || jidFromString(e && e.stack);
      if (jid) {
        resolvedJid = jid;
        console.log('[CHANNEL] rawQuery error se JID extract hua:', resolvedJid);
        return resolvedJid;
      }
      errors.push('rawQuery: ' + (e && e.message));
    }
    // Failure cache nahi hoti — agli call par dobara try hoga.
    console.error('[CHANNEL] channel JID resolve FAIL (' + CHANNEL_LINK + '): ' + errors.join(' | '));
    return null;
  })();
  try { return await resolvingJid; } finally { resolvingJid = null; }
}

// Menu / forwarded-post style messages ke liye View Channel contextInfo.
// JID resolve na ho to forwardedNewsletterMessageInfo lagta hi nahi,
// taake ghalat/purana channel kabhi show na ho.
async function channelContextInfo(sock, mentionedJid) {
  const contextInfo = { forwardingScore: 999, isForwarded: true };
  if (mentionedJid && mentionedJid.length) contextInfo.mentionedJid = mentionedJid;
  const newsletterJid = await resolveChannelJid(sock).catch(() => null);
  if (newsletterJid) {
    contextInfo.forwardedNewsletterMessageInfo = {
      newsletterJid,
      newsletterName: CHANNEL_NAME,
      serverMessageId: 2,
    };
  } else {
    console.error('[CHANNEL] View Channel forward nahi lagega: channel JID resolve nahi hua, upar [CHANNEL] resolve FAIL line dekho');
  }
  return contextInfo;
}

function ownerNumbers() {
  const raw = process.env.OWNER_NUMBER || '923065564342';
  const list = String(raw).split(/[,\s]+/).map(s => s.replace(/\D/g, '')).filter(Boolean);
  return list.length ? list : ['923065564342'];
}

// Connected number ke saare possible sources. sock.user connection-open
// par kabhi ready nahi hota, aur naye Baileys mein id @lid bhi ho sakti
// hai — is liye creds.me / phoneNumber bhi check karo.
function sockNumbers(sock) {
  const candidates = [];
  try {
    const me = (sock && sock.authState && sock.authState.creds && sock.authState.creds.me) || {};
    const user = (sock && sock.user) || {};
    for (const v of [user.id, user.phoneNumber, me.id, me.phoneNumber]) {
      if (!v) continue;
      const s = String(v);
      if (s.endsWith('@lid')) continue; // LID phone number nahi hai
      const n = s.split('@')[0].split(':')[0].replace(/\D/g, '');
      if (n) candidates.push(n);
    }
  } catch (e) {}
  return candidates;
}

function isOwner(sock) {
  const owners = ownerNumbers();
  return sockNumbers(sock).some(n => owners.includes(n));
}

// Per-socket state: parallel retry loops aur duplicate follow roko.
const followState = new WeakMap();
// Reconnect par naya sock banta hai, WeakMap state reset ho jati thi aur
// follow retry loop har reconnect par dobara shuru ho jata tha. Global
// cache: owner+jid ek dafa done = process life mein dobara follow nahi.
const followedKeys = new Set();
function followKey(sock, jid) {
  const n = sockNumbers(sock)[0] || 'owner';
  return n + '|' + jid;
}
function isJsonFollowError(e) {
  const m = String((e && e.message) || e || '');
  return /is not valid JSON/i.test(m) && /120363\d+/.test(m);
}
function stateFor(sock) {
  let st = followState.get(sock);
  if (!st) { st = { attempts: 0, done: false, busy: false, timer: null, skipLogged: false }; followState.set(sock, st); }
  return st;
}
const sleep = ms => new Promise(r => { const t = setTimeout(r, ms); if (t.unref) t.unref(); });

async function followOnce(sock, opts) {
  opts = opts || {};
  if (!sock || typeof sock.newsletterFollow !== 'function') {
    console.error('[CHANNEL] autofollow: newsletterFollow available nahi hai is socket par');
    return false;
  }
  const st = stateFor(sock);
  if (st.done) return true;
  if (st.busy) return false;
  st.busy = true;
  const maxAttempts = opts.maxAttempts || 5;
  const retryDelays = opts.retryDelays || [15000, 30000, 60000, 120000];
  try {
    const initialDelay = opts.initialDelayMs == null ? 3000 : opts.initialDelayMs;
    if (initialDelay > 0 && st.attempts === 0) await sleep(initialDelay);

    const numbers = sockNumbers(sock);
    if (!numbers.length) {
      // sock.user abhi ready nahi — permanent skip mat karo, retry karo.
      st.attempts++;
      console.log('[CHANNEL] autofollow wait: connected number abhi ready nahi (try ' + st.attempts + '/' + maxAttempts + ')');
      scheduleRetry(sock, st, opts, maxAttempts, retryDelays);
      return false;
    }
    if (!isOwner(sock)) {
      if (!st.skipLogged) {
        st.skipLogged = true;
        console.log('[CHANNEL] autofollow skip: connected number owner nahi hai (owner-only hai, doosre number se follow nahi hoga)');
      }
      return false;
    }

    const jid = await resolveChannelJid(sock);
    if (!jid) throw new Error('channel JID resolve nahi hua (' + CHANNEL_LINK + ')');
    if (followedKeys.has(followKey(sock, jid))) { st.done = true; return true; }
    st.attempts++;
    console.log('[CHANNEL] autofollow try ' + st.attempts + '/' + maxAttempts + ' -> ' + jid);
    await sock.newsletterFollow(jid);
    st.done = true;
    followedKeys.add(followKey(sock, jid));
    console.log('[CHANNEL] owner followed ALI KING MD channel ✅', jid);
    return true;
  } catch (e) {
    if (isJsonFollowError(e)) {
      // WhatsApp follow response binary prefix ke saath aata hai, Baileys
      // JSON.parse fail karta hai lekin follow server par ho chuka hota
      // hai. Ise success mano, warna retry loop kabhi khatam nahi hota.
      st.done = true;
      if (st.timer) { clearTimeout(st.timer); st.timer = null; }
      const jid = jidFromString(e && e.message);
      if (jid) followedKeys.add(followKey(sock, jid));
      console.log('[CHANNEL] follow JSON response error — already following/success mana, retry band ✅', jid || '');
      return true;
    }
    console.error('[CHANNEL] follow failed (try ' + st.attempts + '/' + maxAttempts + '):', e && e.message);
    scheduleRetry(sock, st, opts, maxAttempts, retryDelays);
    return false;
  } finally {
    st.busy = false;
  }
}

function scheduleRetry(sock, st, opts, maxAttempts, retryDelays) {
  if (st.done || st.attempts >= maxAttempts || st.timer) {
    if (!st.done && st.attempts >= maxAttempts) console.error('[CHANNEL] autofollow give up after ' + maxAttempts + ' tries — Railway logs / CHANNEL_JID check karo');
    return;
  }
  const delay = retryDelays[Math.min(st.attempts - 1, retryDelays.length - 1)] || 15000;
  console.log('[CHANNEL] autofollow retry in ' + Math.round(delay / 1000) + 's');
  st.timer = setTimeout(() => {
    st.timer = null;
    followOnce(sock, Object.assign({}, opts, { initialDelayMs: 0 }));
  }, delay);
  if (st.timer.unref) st.timer.unref();
}

async function onMessage(sock, msg) {
  try {
    if (!msg || !msg.key || !String(msg.key.remoteJid || '').endsWith('@newsletter')) return;
    if (!isOwner(sock)) return;
    const jid = await resolveChannelJid(sock);
    if (msg.key.remoteJid !== jid) return;
    const serverId = msg.key.server_id || msg.key.serverId || msg.server_id;
    if (!serverId || reacted.has(String(serverId))) return;
    reacted.add(String(serverId));
    if (reacted.size > 500) reacted.delete(reacted.values().next().value);
    const emoji = EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
    try {
      await sock.newsletterReactMessage(jid, String(serverId), emoji);
      console.log('[CHANNEL] reacted', emoji, 'to post', serverId);
    } catch (e) {
      // Follow na ho to react fail hota hai — ek dafa follow karke retry.
      console.error('[CHANNEL] react failed:', e.message, '— follow karke retry');
      const followed = await followOnce(sock, { initialDelayMs: 0, maxAttempts: 1 });
      if (followed) {
        await sock.newsletterReactMessage(jid, String(serverId), emoji);
        console.log('[CHANNEL] reacted', emoji, 'to post', serverId, '(after follow)');
      } else {
        reacted.delete(String(serverId)); // agli duplicate delivery par phir try ho
      }
    }
  } catch (e) {
    console.error('[CHANNEL] react failed:', e && e.message);
  }
}

module.exports = { followOnce, onMessage, CHANNEL_NAME, CHANNEL_INVITE_CODE, CHANNEL_LINK, CHANNEL_JID, normalizeChannelJid, resolveChannelJid, channelContextInfo, isOwner, extractJid, jidFromString };
