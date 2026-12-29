'use strict';
/* BUNTY MD — .apk free, no key needed.
   1) Aptoide public API (ws75.aptoide.com) — search + direct .apk path.
   2) APKPure search scrape fallback.
   3) APKMirror search scrape fallback.
   4) NexOracle sirf agar APK_API_KEY env set ho.
   Document BY URL jata hai (buffer download nahi), footer wrapper lagata hai. */
const axios = require('axios');

const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/133 Mobile Safari/537.36';
const TIMEOUT = 20000;

function fmtSize(bytes) {
  const n = Number(bytes) || 0;
  if (!n) return 'Unknown';
  return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB';
}

/* Aptoide: best match = exact name/package pehle, phir downloads. */
async function aptoideSearch(query) {
  const { data } = await axios.get('https://ws75.aptoide.com/api/7/apps/search', {
    timeout: TIMEOUT, headers: { 'User-Agent': UA },
    params: { query, limit: 10 },
  });
  const list = (data && data.datalist && data.datalist.list) || [];
  const usable = list.filter(a => a && a.file && /^https?:\/\//i.test(a.file.path || ''));
  if (!usable.length) throw new Error('Aptoide: kuch nahi mila');
  const q = query.toLowerCase().trim();
  const score = a => {
    let s = 0;
    const name = String(a.name || '').toLowerCase();
    if (name === q) s += 100;
    else if (name.startsWith(q)) s += 50;
    else if (name.includes(q)) s += 25;
    if (String(a.package || '').toLowerCase().includes(q.replace(/\s+/g, ''))) s += 20;
    s += Math.min(20, Math.log10(((a.stats && a.stats.downloads) || 0) + 1));
    return s;
  };
  usable.sort((a, b) => score(b) - score(a));
  const a = usable[0];
  return {
    name: a.name, package: a.package, version: a.file.vername || '',
    size: fmtSize(a.file.filesize || a.size), sizeBytes: Number(a.file.filesize || a.size) || 0,
    updated: a.updated || a.modified || '', icon: a.icon || '',
    dllink: a.file.path, source: 'Aptoide',
  };
}

/* APKPure scrape: search page se pehla app, phir download page se d.apkpure link. */
async function apkpureSearch(query) {
  const headers = { 'User-Agent': UA };
  const search = await axios.get('https://apkpure.com/search', {
    timeout: TIMEOUT, headers, params: { q: query },
  });
  const html = String(search.data || '');
  if (/Just a moment|challenge-platform/i.test(html)) throw new Error('APKPure: Cloudflare block');
  const m = html.match(/href="(https:\/\/apkpure\.com\/[^"/]+\/[a-zA-Z0-9_.]+)"/);
  if (!m) throw new Error('APKPure: result nahi mila');
  const page = await axios.get(m[1] + '/download', { timeout: TIMEOUT, headers });
  const dl = String(page.data || '').match(/https:\/\/d\.apkpure\.com\/[^"'\s]+/);
  if (!dl) throw new Error('APKPure: download link nahi mila');
  const pkg = m[1].split('/').pop();
  return { name: query, package: pkg, version: '', size: 'Unknown', sizeBytes: 0,
    updated: '', icon: '', dllink: dl[0], source: 'APKPure' };
}

/* APKMirror scrape: search se app page, download button link. */
async function apkmirrorSearch(query) {
  const headers = { 'User-Agent': UA };
  const search = await axios.get('https://www.apkmirror.com/', {
    timeout: TIMEOUT, headers, params: { post_type: 'app_release', searchtype: 'apk', s: query },
  });
  const html = String(search.data || '');
  if (/Just a moment|challenge-platform/i.test(html)) throw new Error('APKMirror: Cloudflare block');
  const m = html.match(/href="(\/apk\/[^"]+?-release\/)"/);
  if (!m) throw new Error('APKMirror: result nahi mila');
  const page = await axios.get('https://www.apkmirror.com' + m[1], { timeout: TIMEOUT, headers });
  const dl = String(page.data || '').match(/href="(\/wp-content\/themes\/APKMirror\/download\.php[^"]+)"/);
  if (!dl) throw new Error('APKMirror: download link nahi mila');
  return { name: query, package: '', version: '', size: 'Unknown', sizeBytes: 0,
    updated: '', icon: '', dllink: 'https://www.apkmirror.com' + dl[1].replace(/&amp;/g, '&'),
    source: 'APKMirror' };
}

async function nexoracleSearch(query) {
  if (!process.env.APK_API_KEY) throw new Error('NexOracle: APK_API_KEY not set');
  const { data } = await axios.get('https://api.nexoracle.com/downloader/apk', {
    timeout: TIMEOUT, params: { apikey: process.env.APK_API_KEY, q: query },
  });
  if (!data || data.status !== 200 || !data.result || !data.result.dllink) {
    throw new Error('NexOracle: result nahi mila');
  }
  const r = data.result;
  return { name: r.name, package: r.package, version: '', size: r.size || 'Unknown',
    sizeBytes: 0, updated: r.lastup || '', icon: r.icon || '', dllink: r.dllink, source: 'NexOracle' };
}

async function findApk(query) {
  const providers = [['aptoide', aptoideSearch], ['apkpure', apkpureSearch],
    ['apkmirror', apkmirrorSearch], ['nexoracle', nexoracleSearch]];
  const reasons = [];
  for (const [name, fn] of providers) {
    const t0 = Date.now();
    try {
      const r = await fn(query);
      console.log('[APK]', name, 'ok', Date.now() - t0 + 'ms:', r.name, r.package);
      return r;
    } catch (e) {
      console.error('[APK]', name, 'fail', Date.now() - t0 + 'ms:', e.message);
      reasons.push(name + ': ' + e.message);
    }
  }
  throw new Error(reasons.join(' | '));
}

async function apkCommand(sock, chatId, message) {
  const userMessage =
    (message.message && (message.message.conversation ||
      (message.message.extendedTextMessage && message.message.extendedTextMessage.text))) || '';
  const appName = userMessage.split(' ').slice(1).join(' ').trim();
  const send = text => sock.sendMessage(chatId, { text }, { quoted: message });
  if (!appName) return send('⚠️ Please provide an app name. Example: `.apk whatsapp`');
  try { await sock.sendMessage(chatId, { react: { text: '⏳', key: message.key } }); } catch (e) {}
  try {
    const r = await findApk(appName);
    const details = '📦 *APK Details* 📦\n\n' +
      `🔖 *Name*: ${r.name}\n` +
      (r.version ? `🏷️ *Version*: ${r.version}\n` : '') +
      (r.package ? `📦 *Package*: ${r.package}\n` : '') +
      `📏 *Size*: ${r.size}` +
      (r.updated ? `\n📅 *Updated*: ${r.updated}` : '');
    const fileName = `${String(r.name).replace(/[^\w\s-]/g, '').trim() || 'app'}.apk`;
    /* Bara APK (>95MB) WhatsApp document mein aksar fail hota hai — link do. */
    if (r.sizeBytes > 95 * 1048576) {
      await send(details + `\n\n⬇️ *Download*: ${r.dllink}`);
    } else {
      try {
        await sock.sendMessage(chatId, {
          document: { url: r.dllink },
          mimetype: 'application/vnd.android.package-archive',
          fileName, caption: details,
        }, { quoted: message });
      } catch (e) {
        console.error('[APK] document send fail, link bhej raha hoon:', e.message);
        await send(details + `\n\n⬇️ *Download*: ${r.dllink}`);
      }
    }
    try { await sock.sendMessage(chatId, { react: { text: '✅', key: message.key } }); } catch (e) {}
  } catch (error) {
    console.error('[APK] all providers failed:', error.message);
    await send('❌ APK nahi mila. Sahi app naam likh kar dobara try karo.');
    try { await sock.sendMessage(chatId, { react: { text: '❌', key: message.key } }); } catch (e) {}
  }
}

module.exports = apkCommand;
module.exports._test = { aptoideSearch, apkpureSearch, apkmirrorSearch, findApk, fmtSize };
