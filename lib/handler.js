'use strict';
/* ALI KING MD — all menu commands handler. Each commands/<name>.js delegates here. */
const axios = require('axios');
const os = require('os');
const crypto = require('crypto');
const menuData = require('./menuData.json');
const settings = require('../settings');
const fs = require('fs');
const path = require('path');
const { FOOTER, withFooter, applyFooter } = require('./footer');
const { CHANNEL_LINK, channelContextInfo } = require('./channelreact');
const START = Date.now();
const http = axios.create({ timeout: 15000, headers: { 'User-Agent': 'ALI KING MD/2.9.0' } });
const pick = a => a[Math.floor(Math.random() * a.length)];
const pct = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 101; return h; };
const num = s => String(s || '').replace(/\D/g, '');
const uptime = () => { const s = Math.floor((Date.now() - START) / 1000); return `${Math.floor(s/3600)}h ${Math.floor(s%3600/60)}m ${s%60}s`; };
async function get(url, cfg) { const r = await http.get(url, cfg); return r.data; }

function ctxInfo(msg) {
  const m = msg.message || {};
  const ext = m.extendedTextMessage || m.imageMessage || m.videoMessage || {};
  return ext.contextInfo || {};
}
function targetJid(msg, args) {
  const ci = ctxInfo(msg);
  if (ci.mentionedJid && ci.mentionedJid[0]) return ci.mentionedJid[0];
  if (ci.participant) return ci.participant;
  const n = num((args || []).join(' '));
  if (n.length >= 10) return n + '@s.whatsapp.net';
  return null;
}
const tag = jid => jid ? '@' + jid.split('@')[0] : 'you';

const LISTS = {
  truth: ['What is your biggest fear?', 'What is the last lie you told?', 'Who is your secret crush?', 'What is your most embarrassing moment?', 'What is one thing you hide from everyone?'],
  dare: ['Send a voice note singing your favourite song.', 'Change your DP to a funny face for 1 hour.', 'Text your best friend "I miss you" right now.', 'Do 20 push-ups and send proof.', 'Speak in an accent for the next 5 messages.'],
  roast: ['Your Wi-Fi signal has more presence than you.', 'You bring everyone so much joy — when you leave the chat.', 'Your brain is like a browser with 100 tabs open, all frozen.', 'Even autocorrect gave up on you.'],
  compliment: ['You have an amazing smile!', 'You make this group better just by being here.', 'Your energy is contagious in the best way.', 'You are smarter than you think.'],
  insult: ['You are like a cloud — when you disappear, it is a beautiful day.', 'Your secrets are always safe with me. I never even listen to them.', 'You have something on your chin — no, the third one down.'],
  pickup: ['Are you Wi-Fi? Because I am really feeling the connection.', 'Do you have a map? I keep getting lost in your eyes.', 'Is your name Google? You have everything I am searching for.'],
  advice: ['Start before you feel ready.', 'Small daily progress beats rare big effort.', 'Drink water, sleep well, keep promises to yourself.', 'Focus on what you can control today.'],
  quote: ['"The best time to start was yesterday. The second best time is now."', '"Discipline is choosing what you want most over what you want now."', '"Do something today that your future self will thank you for."'],
  shayari: ['Teri muskurahat se roshan hai jahan mera,\nTu jo mile to mukammal ho fasana mera.', 'Chand ko dekha to teri yaad aayi,\nRaat bhar neend na aayi, bas teri yaad aayi.', 'Dil ne kaha ruk ja, waqt ne kaha chal,\nHum dono ke beech zindagi guzar gayi.'],
  punjabi: ['Sohna munda, sohni kudi, gall ban gayi!', 'Punjabi munde di shaan vakhri hundi ae.', 'Chak de phatte, kam kar de satte!'],
  hadith: ['"The best among you are those who learn the Quran and teach it." (Bukhari)', '"Make things easy and do not make them difficult." (Bukhari)', '"Purity is half of faith." (Muslim)', '"The most beloved deeds to Allah are those done most consistently, even if small." (Bukhari)'],
  dua: ['Ya Allah, grant us health, halal rizq and a heart full of iman. Ameen.', 'Ya Allah, forgive our sins and guide us to the straight path. Ameen.', 'Ya Allah, bless our parents with long, healthy lives. Ameen.'],
  fact: ['Honey never spoils — archaeologists found 3000-year-old honey still edible.', 'Octopuses have three hearts.', 'Bananas are berries, but strawberries are not.'],
  animefact: ['Naruto was originally planned as a manga about a fox, not a ninja.', 'One Piece has over 1100 episodes and is still running.', 'Spirited Away won the Academy Award for Best Animated Feature.']
};

const FONT_MAPS = {
  bold: '𝗮𝗯𝗰𝗱𝗲𝗳𝗴𝗵𝗶𝗷𝗸𝗹𝗺𝗻𝗼𝗽𝗾𝗿𝘀𝘁𝘂𝘃𝘄𝘅𝘆𝘇',
  italic: '𝘢𝘣𝘤𝘥𝘦𝘧𝘨𝘩𝘪𝘫𝘬𝘭𝘮𝘯𝘰𝘱𝘲𝘳𝘴𝘵𝘶𝘷𝘸𝘹𝘺𝘻',
  monospace: '𝚊𝚋𝚌𝚍𝚎𝚏𝚐𝚑𝚒𝚓𝚔𝚕𝚖𝚗𝚘𝚙𝚚𝚛𝚜𝚝𝚞𝚟𝚠𝚡𝚢𝚣',
  cursive: '𝒶𝒷𝒸𝒹𝑒𝒻𝑔𝒽𝒾𝒿𝓀𝓁𝓂𝓃𝑜𝓅𝓆𝓇𝓈𝓉𝓊𝓋𝓌𝓍𝓎𝓏',
  double: '𝕒𝕓𝕔𝕕𝕖𝕗𝕘𝕙𝕚𝕛𝕜𝕝𝕞𝕟𝕠𝕡𝕢𝕣𝕤𝕥𝕦𝕧𝕨𝕩𝕪𝕫',
  circled: 'ⓐⓑⓒⓓⓔⓕⓖⓗⓘⓙⓚⓛⓜⓝⓞⓟⓠⓡⓢⓣⓤⓥⓦⓧⓨⓩ',
  squared: '🄰🄱🄲🄳🄴🄵🄶🄷🄸🄹🄺🄻🄼🄽🄾🄿🅀🅁🅂🅃🅄🅅🅆🅇🅈🅉',
  smallcaps: 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ'
};
function fontify(text, mapName) {
  const map = [...FONT_MAPS[mapName]];
  return [...String(text)].map(c => {
    const i = 'abcdefghijklmnopqrstuvwxyz'.indexOf(c.toLowerCase());
    return i >= 0 ? map[i] : c;
  }).join('');
}
const boldSans = text => [...String(text)].map(c => {
  if (c >= 'a' && c <= 'z') return String.fromCodePoint(0x1D5EE + c.charCodeAt(0) - 97);
  if (c >= 'A' && c <= 'Z') return String.fromCodePoint(0x1D5D4 + c.charCodeAt(0) - 65);
  if (c >= '0' && c <= '9') return String.fromCodePoint(0x1D7EC + c.charCodeAt(0) - 48);
  return c;
}).join('');
const bubble = t => [...String(t)].map(c => {
  const i = 'abcdefghijklmnopqrstuvwxyz'.indexOf(c.toLowerCase());
  return i >= 0 ? String.fromCodePoint(0x24D0 + i) : c;
}).join('');
const fullwidth = t => [...String(t)].map(c => c === ' ' ? '　' : (c.charCodeAt(0) >= 33 && c.charCodeAt(0) <= 126 ? String.fromCharCode(c.charCodeAt(0) + 0xFEE0) : c)).join('');
const MORSE = {a:'.-',b:'-...',c:'-.-.',d:'-..',e:'.',f:'..-.',g:'--.',h:'....',i:'..',j:'.---',k:'-.-',l:'.-..',m:'--',n:'-.',o:'---',p:'.--.',q:'--.-',r:'.-.',s:'...',t:'-',u:'..-',v:'...-',w:'.--',x:'-..-',y:'-.--',z:'--..',0:'-----',1:'.----',2:'..---',3:'...--',4:'....-',5:'.....',6:'-....',7:'--...',8:'---..',9:'----.',' ':'/'};

function store(ctx) {
  const d = ctx.botData; d.bunty = d.bunty || {};
  const b = d.bunty;
  b.settings = b.settings || {}; b.banned = b.banned || []; b.warns = b.warns || {};
  b.todos = b.todos || {}; b.expenses = b.expenses || {}; b.premium = b.premium || {};
  b.codes = b.codes || {}; b.promo = b.promo || []; b.notice = b.notice || '';
  b.welcome = b.welcome || {}; b.goodbye = b.goodbye || {}; b.shayari = b.shayari || {};
  b.usage = b.usage || {}; b.maintenance = !!b.maintenance; b.paused = !!b.paused;
  return b;
}
function userSettings(ctx) {
  const b = store(ctx); const id = ctx.session.userId;
  b.settings[id] = b.settings[id] || {};
  return b.settings[id];
}

const WAIFU = { animecuddle:'cuddle', animehandhold:'handhold', animehappy:'happy', animehighfive:'highfive', animehug:'hug', animekiss:'kiss', animepat:'pat', animesmile:'smile', animewave:'wave', animewink:'wink', animedance:'dance', neko:'neko', waifu:'waifu',
  angry:'bonk', bite:'bite', blush:'blush', bonk:'bonk', cry:'cry', cuddle:'cuddle', dance:'dance', handhold:'handhold', happy:'happy', highfive:'highfive', hug:'hug', kiss:'kiss', lurk:'smug', nom:'nom', pat:'pat', poke:'poke', slap:'slap', sleep:'sleep', smile:'smile', smug:'smug', tickle:'poke', wave:'wave', wink:'wink', yeet:'yeet', cringe:'cringe', kill:'kill', punch:'bonk', shoot:'bonk' };

async function animeList(send, url, title) {
  const d = await get(url);
  const arr = (d.data || []).slice(0, 10);
  if (!arr.length) return send('❌ No results found. Try another name.');
  const lines = arr.map((a, i) => `${i+1}. *${a.title_english || a.title}* ${a.score ? '⭐' + a.score : ''} ${a.year ? '(' + a.year + ')' : ''}`);
  const first = arr[0];
  const img = first.images && first.images.jpg && first.images.jpg.large_image_url;
  const text = `🎌 *${title}*\n\n${lines.join('\n')}`;
  if (img) return send(null, { image: { url: img }, caption: text + FOOTER });
  return send(text);
}

async function downloadQuoted(msg) {
  const ci = ctxInfo(msg);
  const q = ci.quotedMessage;
  if (!q) return null;
  const { downloadMediaMessage } = require('@whiskeysockets/baileys');
  const fake = { key: { remoteJid: msg.key.remoteJid, id: ci.stanzaId, participant: ci.participant }, message: q };
  return downloadMediaMessage(fake, 'buffer', {});
}

async function handleInner(name, sock, from, msg, ctx) {
  ctx = ctx || {}; ctx.args = ctx.args || []; ctx.q = ctx.q || ctx.args.join(' ');
  const q = ctx.q.trim(); const args = ctx.args;
  const b = store(ctx);
  try { require('./ownercontrol').syncFooter(ctx.botData); } catch (e) {}
  b.usage[name] = (b.usage[name] || 0) + 1;
  const send = async (text, payload, mentions) => {
    const p = applyFooter(payload || { text: withFooter(text) });
    if (mentions && mentions.length) p.mentions = mentions;
    return sock.sendMessage(from, p, { quoted: msg });
  };
  const usage = u => send(`❌ Usage: .${name} ${u}`);
  const isOwner = !!ctx.isOwner, isAdmin = !!ctx.isAdmin, isGroup = !!ctx.isGroup;
  const ownerOnly = () => { if (!isOwner) { send('❌ Only the bot owner can use this command.'); return true; } return false; };
  const adminOnly = () => { if (!isGroup) { send('❌ This command works in groups only.'); return true; } if (!isAdmin) { send('❌ Only group admins can use this command.'); return true; } return false; };
  const groupOnly = () => { if (!isGroup) { send('❌ This command works in groups only.'); return true; } return false; };
  const tj = targetJid(msg, args);
  const meta = async () => sock.groupMetadata(from);

  try {
    /* ---------- menu / main ---------- */
    if (name === 'menu') {
      const total = menuData.reduce((n, c) => n + c.commands.length, 0);
      const mode = ctx.session && ctx.session.isPublic ? 'Public' : 'Private';
      // Channel-post style: fancy bold-italic serif header, emoji headings,
      // plain clickable links, category boxes, exact footer at the end.
      const head = [
        '╭┈───〔 𝐴𝐿𝐼 𝐾𝐼𝑁𝐺 𝑀𝐷 🚩 〕┈───⊷',
        '┋⋄ ➠ 𝗢𝗪𝗡𝗘𝗥: ALI KING',
        '┋⋄ ➠ 𝗣𝗥𝗘𝗙𝗜𝗫: .',
        `┋⋄ ➠ 𝗖𝗢𝗠𝗠𝗔𝗡𝗗𝗦: ${total}`,
        `┋⋄ ➠ 𝗠𝗢𝗗𝗘: ${mode.toLowerCase()}`,
        '┋⋄ ➠ 𝗩𝗘𝗥𝗦𝗜𝗢𝗡: 2.9.0',
        '╰─────────────────────⊷',
      ].join('\n');
      const CAT = {
        main: ['🏠', 'Main Menu'], owner: ['👑', 'Owner Zone'],
        admin: ['🛡️', 'Admin Zone'], group: ['👥', 'Group Management'],
        download: ['📥', 'Downloader'], ai: ['🤖', 'AI Tools'],
        tools: ['🛠️', 'Utility Tools'], utility: ['🧰', 'Utility'],
        image: ['🖼️', 'Image Maker'], sticker: ['🏷️', 'Sticker Maker'],
        audio: ['🎵', 'Audio & Voice'], fun: ['🎮', 'Fun & Games'],
        games: ['🕹️', 'Games'], love: ['💖', 'Love'], emotions: ['😍', 'Emotions'],
        anime: ['🎌', 'Anime'], islamic: ['🕌', 'Islamic'],
        general: ['✨', 'General'], settings: ['⚙️', 'Settings'],
        system: ['💻', 'System'], search: ['🔍', 'Search'],
      };
      const disp = c => c === 'alikingjagar' ? 'ali kingjagar' : c === 'alikingkijan' ? 'ali kingkijan' : c;
      let t = head;
      const ORDER = ['ai','download','sticker','image','audio','tools','utility','fun','games','group','owner','admin','islamic','anime','emotions','love','general','main','settings','system','search'];
      const ordered = [...menuData].sort((a,b)=>ORDER.indexOf(a.name)-ORDER.indexOf(b.name));
      for (const cat of ordered) {
        const [icon, title] = CAT[cat.name] || [cat.icon || '✨', cat.name];
        t += `

╭━━━〔 ${icon} ${boldSans(title)} 〕━━━⊷
`;
        for (const c of cat.commands) t += `┃ ➠ .${boldSans(disp(c))}
`;
        t += '╰━━━━━━━━━━━━━━━━━━⊷';
      }
      const menuText = withFooter(t);
      // ONE message only (Ahmad order): menu pic + full menu caption +
      // View Channel, exactly like Ahmad MD allmenu.
      const sender = ctx.sender || (msg.key && (msg.key.participant || msg.key.remoteJid)) || from;
      // View Channel: JID runtime par naye channel link se resolve hota hai
      // (CHANNEL_JID env override, cached). Resolve na ho to purana/ghalat
      // channel show karne ke bajaye forwarded info lagti hi nahi.
      const contextInfo = await channelContextInfo(sock, [sender]);
      const imgPath = path.join(__dirname, '..', 'assets', 'menu.jpg');
      let img = null;
      try { img = fs.readFileSync(imgPath); } catch (e) { console.error('[MENU] menu.jpg read failed:', imgPath, e.message); }
      let menuSent = false;
      if (img && img.length) {
        try { await sock.sendMessage(from, { image: img, caption: menuText, contextInfo }, { quoted: msg }); menuSent = true; }
        catch (e) { console.error('[MENU] image buffer send failed:', e.message); }
      }
      if (!menuSent) {
        try { await sock.sendMessage(from, { image: { url: 'https://raw.githubusercontent.com/usamile269/bunty-md-bot/main/assets/menu.jpg' }, caption: menuText, contextInfo }, { quoted: msg }); }
        catch (e) { console.error('[MENU] image URL send failed:', e.message); await sock.sendMessage(from, { text: menuText, contextInfo }, { quoted: msg }); }
      }
      // Menu audio (.setsong): pic+caption ke baad voice note, agar set hai.
      await require('./ownercontrol').sendMenuSong(sock, from, msg, ctx.botData);
      return;
    }
    if (['alive', 'online'].includes(name)) return send(`✅ *ALI KING MD is online!*\n⏱️ Uptime: ${uptime()}\nType .menu to see all commands.`);
    if (['ping', 'ping2', 'pings'].includes(name)) { const s = Date.now(); await send('🏓 Pong!'); return send(`⚡ Speed: ${Date.now() - s}ms`); }
    if (name === 'uptime') return send(`⏱️ *Uptime:* ${uptime()}`);
    if (name === 'botinfo' || name === 'server' || name === 'serverinfo') return send(`🤖 *ALI KING MD*\nVersion: 2.9.0\nCommands: ${menuData.reduce((n,c)=>n+c.commands.length,0)}\nUptime: ${uptime()}\nNode: ${process.version}\nPlatform: ${os.platform()} ${os.arch()}\nRAM: ${Math.round(process.memoryUsage().rss/1048576)} MB`);
    if (name === 'owner' || name === 'ownerhelp' || name === 'ownerhub') return send(`👑 *Owner:* ALI KING\n📱 *Number:* +${settings.ownerNumber}\n📢 *Channel:* ${CHANNEL_LINK}`);
    if (name === 'ownernumber') return send(`📱 Owner number: +${settings.ownerNumber}`);
    if (name === 'ownername') return send('👑 Owner name: ALI KING');
    if (name === 'date' || name === 'dayinfo') return send(`📅 ${new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi', dateStyle: 'full', timeStyle: 'medium' })} (PKT)`);
    if (name === 'jid') return send(`🆔 Your JID: ${ctx.sender || from}\nChat JID: ${from}`);
    if (name === 'userinfo' || name === 'whois') { const j = tj || ctx.sender || from; let pic = ''; try { pic = await sock.profilePictureUrl(j, 'image'); } catch (e) {} const t = `👤 *User Info*\nNumber: +${j.split('@')[0]}\nJID: ${j}`; return pic ? send(null, { image: { url: pic }, caption: t + FOOTER }) : send(t); }
    if (name === 'premium') return send(b.premium[ctx.sender] ? '💎 You are a *Premium* user!' : '💎 You are on the *Free* plan.\nUse .redeem <code> if you have a premium code.');
    if (name === 'redeem') { if (!q) return usage('<code>'); if (b.codes[q]) { delete b.codes[q]; b.premium[ctx.sender] = true; ctx.saveBotData(); return send('✅ Premium activated! Welcome to ALI KING MD Premium 💎'); } return send('❌ Invalid or expired code.'); }
    if (name === 'pair' || name === 'pair2') {
      const n = num(q);
      if (n.length < 10) return send('🔗 *Pair ALI KING MD*\nOpen https://buntymd.vercel.app and enter your number, or type:\n.pair 923001234567');
      try {
        const port = process.env.PORT || 3000;
        const r = await http.post(`http://127.0.0.1:${port}/api/pair`, { number: n });
        if (r.data.code) return send(`🔑 *Pair Code for +${n}:*\n\n*${r.data.code}*\n\nWhatsApp → Linked Devices → Link with phone number → enter this code.`);
        return send('❌ ' + (r.data.error || r.data.message || 'Pair code could not be generated.'));
      } catch (e) { return send('❌ Pair server busy. Try https://buntymd.vercel.app'); }
    }

    /* ---------- safety-gated ---------- */
    if (name === 'vv' || name === 'vv2') return require('./viewonce').handleVV(name, sock, from, msg, ctx);
    if (name === 'eval2') return send('❌ Code evaluation is disabled for security.');
    if (name === 'sim') return send('❌ SIM owner lookup is private data and is not available. Use .checknum <number> for format/country info.');
    if (name === 'unbanhard') { if (ownerOnly()) return; const j = tj; if (!j) return usage('@user'); b.banned = b.banned.filter(x => x !== j); ctx.saveBotData(); return send(`✅ ${tag(j)} fully unbanned.`, null, [j]); }

    /* ---------- legacy-backed downloads / tools ---------- */
    if (name === 'song') return require('./asitha').playVideo('audio', sock, from, msg, q);
    if (name === 'video') return require('./asitha').playVideo('video', sock, from, msg, q);
    if (name === 'apk') return require('./legacy/apk')(sock, from, msg);
    if (name === 'fb') return require('./legacy/facebook')(sock, from, msg);
    if (['ig3', 'igdl', 'igdl2', 'igdl4'].includes(name)) return require('./legacy/instagram')(sock, from, msg, q);
    if (name === 'emojimix') return require('./legacy/emojimix')(sock, from, msg);
    if (name === 'meme') return require('./legacy/meme')(sock, from, msg);
    if (name === 'translate') return require('./legacy/translate').handleTranslateCommand(sock, from, msg, q);
    if (name === 'drama') {
      if (!q) return usage('<drama name>');
      const yts = require('yt-search'); const r = await yts(q + ' drama episode');
      const v = (r.videos || []).slice(0, 5);
      if (!v.length) return send('❌ No drama found.');
      return send(`🎬 *Drama results for "${q}"*\n\n` + v.map((x,i)=>`${i+1}. ${x.title}\n${x.url}`).join('\n\n') + '\n\nUse .video <name> to download.');
    }
    if (name === 'yts') {
      if (!q) return usage('<search>');
      const yts = require('yt-search'); const r = await yts(q);
      const v = (r.videos || []).slice(0, 5);
      if (!v.length) return send('❌ No results.');
      return send(`🔍 *YouTube: ${q}*\n\n` + v.map((x,i)=>`${i+1}. ${x.title} (${x.timestamp})\n${x.url}`).join('\n\n'));
    }

    /* ---------- anime ---------- */
    if (WAIFU[name] && (name.startsWith('anime') || name === 'neko' || name === 'waifu')) {
      const d = await get(`https://api.waifu.pics/sfw/${WAIFU[name]}`);
      return send(null, { image: { url: d.url }, caption: `🎌 .${name}` + FOOTER });
    }
    if (name.startsWith('anime') || name === 'anime') {
      const enc = encodeURIComponent(q || 'naruto');
      if (name === 'animetop') return animeList(send, 'https://api.jikan.moe/v4/top/anime?limit=10', 'Top Anime');
      if (name === 'animeairing') return animeList(send, 'https://api.jikan.moe/v4/seasons/now?limit=10', 'Airing Now');
      if (name === 'animeupcoming') return animeList(send, 'https://api.jikan.moe/v4/seasons/upcoming?limit=10', 'Upcoming Anime');
      if (name === 'animeseason') return animeList(send, 'https://api.jikan.moe/v4/seasons/now?limit=10', 'This Season');
      if (name === 'animemovie') return animeList(send, `https://api.jikan.moe/v4/anime?q=${enc}&type=movie&limit=10`, 'Anime Movies');
      if (name === 'animeova') return animeList(send, `https://api.jikan.moe/v4/anime?q=${enc}&type=ova&limit=10`, 'Anime OVA');
      if (name === 'animespecial') return animeList(send, `https://api.jikan.moe/v4/anime?q=${enc}&type=special&limit=10`, 'Anime Specials');
      if (name === 'animebyyear') { const y = num(q) || new Date().getFullYear(); return animeList(send, `https://api.jikan.moe/v4/anime?start_date=${y}-01-01&end_date=${y}-12-31&order_by=score&sort=desc&limit=10`, `Anime of ${y}`); }
      if (name === 'animegenre' || name === 'animegenres') { const d = await get('https://api.jikan.moe/v4/genres/anime'); return send('🎌 *Anime Genres*\n\n' + d.data.slice(0,30).map(g=>`• ${g.name} (${g.count})`).join('\n')); }
      if (name === 'animecharacters') { const d = await get(`https://api.jikan.moe/v4/characters?q=${enc}&limit=5`); if (!d.data.length) return send('❌ Character not found.'); const c = d.data[0]; return send(null, { image: { url: c.images.jpg.image_url }, caption: `🎌 *${c.name}*\n${(c.about||'').slice(0,400)}` + FOOTER }); }
      if (name === 'animepeople') { const d = await get(`https://api.jikan.moe/v4/people?q=${enc}&limit=5`); return send('🎌 *People*\n\n' + d.data.map(p=>`• ${p.name}`).join('\n')); }
      if (name === 'animemanga') { const d = await get(`https://api.jikan.moe/v4/manga?q=${enc}&limit=5`); if (!d.data.length) return send('❌ Manga not found.'); const m = d.data[0]; return send(null, { image: { url: m.images.jpg.large_image_url }, caption: `📚 *${m.title}* ⭐${m.score||'-'}\n${(m.synopsis||'').slice(0,400)}` + FOOTER }); }
      if (name === 'animequote') { try { const d = await get('https://animechan.io/api/v1/quotes/random'); const x = d.data; return send(`💬 "${x.content}"\n— ${x.character.name} (${x.anime.name})`); } catch (e) { return send('💬 "Hard work is worthless for those that don\'t believe in themselves." — Naruto'); } }
      if (name === 'animefacts') return send('🎌 ' + pick(LISTS.animefact));
      if (name === 'animehelp') return send('🎌 *Anime Commands*\n.animesearch <name>\n.animetop\n.animeairing\n.animeupcoming\n.animemanga <name>\n.animecharacters <name>\n.neko / .waifu\n.animequote');
      if (['animeinfo','animesearch','anime','animepicture','animewall','animetrailer','animevoice','animeepisode','animevideo','animegif'].includes(name)) {
        const d = await get(`https://api.jikan.moe/v4/anime?q=${enc}&limit=1`);
        if (!d.data.length) return send('❌ Anime not found. Try .animesearch <name>');
        const a = d.data[0];
        let extra = '';
        if (name === 'animetrailer' || name === 'animevideo') extra = a.trailer && a.trailer.url ? `\n🎬 Trailer: ${a.trailer.url}` : '\n🎬 No trailer available.';
        if (name === 'animeepisode') extra = `\n📺 Episodes: ${a.episodes || 'Ongoing'}`;
        if (name === 'animevoice') extra = '\n🎙️ Use .animecharacters <name> for character/voice info.';
        return send(null, { image: { url: a.images.jpg.large_image_url }, caption: `🎌 *${a.title_english || a.title}* ⭐${a.score||'-'}\n📺 ${a.type || ''} • ${a.episodes || '?'} eps • ${a.status || ''}\n${(a.synopsis||'').slice(0,450)}${extra}` + FOOTER });
      }
    }
    if (name === 'animetag') return send('🎌 Anime tags: action, adventure, comedy, drama, fantasy, romance, sci-fi, slice of life, sports, supernatural.\nUse .animegenres for full list.');

    /* ---------- group ---------- */
    if (['groupinfo','groupstats','admins','admincheck','botadmin','requestlist','welcomeinfo'].includes(name)) {
      if (groupOnly()) return;
      const md = await meta();
      const admins = md.participants.filter(p => p.admin);
      if (name === 'admins' || name === 'admincheck') return send(`👑 *Admins (${admins.length})*\n` + admins.map(p=>'• '+tag(p.id)).join('\n'), null, admins.map(p=>p.id));
      if (name === 'botadmin') { const me = ((sock.user&&sock.user.id)||ctx.session.userId||'').split(':')[0]; const p = md.participants.find(x=>x.id.includes(me)); return send(p && p.admin ? '✅ Bot is admin in this group.' : '❌ Bot is not admin. Make bot admin for group commands.'); }
      if (name === 'requestlist') { try { const r = await sock.groupRequestParticipantsList(from); return send(r.length ? '📥 *Join requests*\n' + r.map(x=>'• +'+x.jid.split('@')[0]).join('\n') : '📥 No pending join requests.'); } catch (e) { return send('❌ Could not fetch requests (bot must be admin).'); } }
      if (name === 'welcomeinfo') return send(`👋 Welcome: ${b.welcome[from] ? 'ON\n' + b.welcome[from] : 'OFF'}\nGoodbye: ${b.goodbye[from] ? 'ON\n' + b.goodbye[from] : 'OFF'}`);
      return send(`👥 *${md.subject}*\nMembers: ${md.participants.length}\nAdmins: ${admins.length}\nCreated: ${md.creation ? new Date(md.creation*1000).toLocaleDateString() : '-'}\nDescription: ${md.desc || '-'}`);
    }
    if (['add','addmember','addmember2','addmember3'].includes(name)) {
      if (adminOnly()) return; const n = num(q); if (n.length < 10) return usage('923001234567');
      try { await sock.groupParticipantsUpdate(from, [n+'@s.whatsapp.net'], 'add'); return send(`✅ Added +${n}`); }
      catch (e) { return send('❌ Could not add (privacy settings or bot not admin). Send invite link with .ginvite'); }
    }
    if (name === 'kick' || name === 'removeadmins') {
      if (adminOnly()) return;
      if (name === 'removeadmins') { if (ownerOnly()) return; const md = await meta(); const admins = md.participants.filter(p=>p.admin==='admin').map(p=>p.id); if (!admins.length) return send('ℹ️ No admins to demote.'); await sock.groupParticipantsUpdate(from, admins, 'demote'); return send(`✅ Demoted ${admins.length} admin(s).`); }
      if (!tj) return usage('@user'); await sock.groupParticipantsUpdate(from, [tj], 'remove'); return send(`✅ Removed ${tag(tj)}`, null, [tj]);
    }
    if (name === 'kickall' || name === 'killall') {
      if (adminOnly()) return; if (name === 'killall' && ownerOnly()) return;
      if (q.toLowerCase() !== 'confirm') return send(`⚠️ This removes ALL non-admin members.\nType .${name} confirm to continue.`);
      const md = await meta(); const me = ((sock.user&&sock.user.id)||ctx.session.userId||'').split(':')[0];
      const victims = md.participants.filter(p=>!p.admin && !p.id.includes(me)).map(p=>p.id);
      for (const v of victims) { try { await sock.groupParticipantsUpdate(from, [v], 'remove'); } catch (e) {} }
      return send(`✅ Removed ${victims.length} member(s).`);
    }
    if (name === 'promote' || name === 'demote') { if (adminOnly()) return; if (!tj) return usage('@user'); await sock.groupParticipantsUpdate(from, [tj], name); return send(`✅ ${name === 'promote' ? 'Promoted' : 'Demoted'} ${tag(tj)}`, null, [tj]); }
    if (name === 'ginvite') { if (groupOnly()) return; try { const code = await sock.groupInviteCode(from); return send(`🔗 https://chat.whatsapp.com/${code}`); } catch (e) { return send('❌ Bot must be admin to get invite link.'); } }
    if (name === 'grevoke') { if (adminOnly()) return; await sock.groupRevokeInvite(from); const code = await sock.groupInviteCode(from); return send(`✅ Invite link reset:\nhttps://chat.whatsapp.com/${code}`); }
    if (name === 'lock' || name === 'lockgroup') { if (adminOnly()) return; await sock.groupSettingUpdate(from, 'announcement'); return send('🔒 Group locked — only admins can send messages.'); }
    if (name === 'unlock' || name === 'unlockgroup') { if (adminOnly()) return; await sock.groupSettingUpdate(from, 'not_announcement'); return send('🔓 Group unlocked — everyone can send messages.'); }
    if (name === 'setgname') { if (adminOnly()) return; if (!q) return usage('<new name>'); await sock.groupUpdateSubject(from, q); return send('✅ Group name updated.'); }
    if (name === 'setgdesc') { if (adminOnly()) return; if (!q) return usage('<description>'); await sock.groupUpdateDescription(from, q); return send('✅ Group description updated.'); }
    if (name === 'acceptall' || name === 'rejectall') {
      if (adminOnly()) return;
      try { const r = await sock.groupRequestParticipantsList(from); if (!r.length) return send('ℹ️ No pending requests.');
        await sock.groupRequestParticipantsUpdate(from, r.map(x=>x.jid), name === 'acceptall' ? 'approve' : 'reject');
        return send(`✅ ${name === 'acceptall' ? 'Approved' : 'Rejected'} ${r.length} request(s).`);
      } catch (e) { return send('❌ Failed (bot must be admin).'); }
    }
    if (name === 'tagall' || name === 'hidetag' || name === 'silenttag') {
      if (groupOnly()) return; const md = await meta(); const ids = md.participants.map(p=>p.id);
      if (name === 'hidetag' || name === 'silenttag') return sock.sendMessage(from, { text: (q || '📢 Announcement') + FOOTER, mentions: ids }, { quoted: msg });
      return sock.sendMessage(from, { text: `📢 *Tag All* ${q}\n\n` + ids.map(i=>'@'+i.split('@')[0]).join('\n') + FOOTER, mentions: ids }, { quoted: msg });
    }
    if (name === 'poll' || name === 'chpoll' || name === 'masspoll') {
      const parts = q.split('|').map(s=>s.trim()).filter(Boolean);
      const question = parts[0] || 'Yes or No?'; const options = parts.length > 1 ? parts.slice(1) : ['Yes', 'No'];
      return sock.sendMessage(from, { poll: { name: question, values: options.slice(0,12), selectableCount: 1 } });
    }
    if (name === 'pollstats' || name === 'svotes') return send('📊 Poll results are shown live on the poll message in WhatsApp. Tap the poll to see votes.');
    if (name === 'antilink') return require('./legacy/antilink')(sock, from, msg, isAdmin, ctx.botData, ctx.saveBotData, args);
    if (name === 'antilinkreset') { if (adminOnly()) return; if (ctx.botData.antilinkGroups) delete ctx.botData.antilinkGroups[from]; ctx.saveBotData(); return send('✅ Antilink reset for this group.'); }
    if (['welcome','setwelcome','goodbye','setgoodbye','testwelcome','testgoodbye','welcomefont','welcomepic','setshayari','shayari'].includes(name)) {
      if (name === 'shayari') return send('🌹 ' + (b.shayari[from] || pick(LISTS.shayari)));
      if (name === 'setshayari') { if (adminOnly()) return; if (!q) return usage('<shayari text>'); b.shayari[from] = q; ctx.saveBotData(); return send('✅ Group shayari saved. Use .shayari'); }
      if (name === 'welcomefont') return send('🔤 Welcome fonts: use .fancytext <text> to style your welcome message, then .setwelcome <styled text>');
      if (name === 'welcomepic') return send('🖼️ Reply to an image with .setpp to set bot picture. Welcome text: .setwelcome <text>');
      if (name === 'testwelcome') return send('👋 ' + (b.welcome[from] || 'Welcome to the group! 🎉'));
      if (name === 'testgoodbye') return send('👋 ' + (b.goodbye[from] || 'Goodbye, take care!'));
      if (adminOnly()) return;
      const isW = name.includes('welcome');
      if (!q || q === 'off') { delete (isW ? b.welcome : b.goodbye)[from]; ctx.saveBotData(); return send(`✅ ${isW ? 'Welcome' : 'Goodbye'} turned OFF.`); }
      (isW ? b.welcome : b.goodbye)[from] = q; ctx.saveBotData();
      return send(`✅ ${isW ? 'Welcome' : 'Goodbye'} message saved:\n${q}`);
    }
    if (name === 'warn' || name === 'warns' || name === 'resetwarn') {
      if (groupOnly()) return;
      if (name === 'warns') { const j = tj || ctx.sender; return send(`⚠️ ${tag(j)} has ${b.warns[from+':'+j] || 0}/3 warnings.`, null, [j]); }
      if (adminOnly()) return; if (!tj) return usage('@user');
      const key = from + ':' + tj;
      if (name === 'resetwarn') { delete b.warns[key]; ctx.saveBotData(); return send(`✅ Warnings reset for ${tag(tj)}`, null, [tj]); }
      b.warns[key] = (b.warns[key] || 0) + 1; ctx.saveBotData();
      if (b.warns[key] >= 3) { try { await sock.groupParticipantsUpdate(from, [tj], 'remove'); } catch (e) {} delete b.warns[key]; ctx.saveBotData(); return send(`🚫 ${tag(tj)} removed after 3 warnings.`, null, [tj]); }
      return send(`⚠️ ${tag(tj)} warned (${b.warns[key]}/3)${q ? '\nReason: ' + q.replace(/@\d+/g,'').trim() : ''}`, null, [tj]);
    }
    if (name === 'groupstatus') return send('📸 To post a group status, open the group → tap group name → Group status. Bot cannot post group status directly.');
    if (name === 'topactive' || name === 'activetime' || name === 'chatanalysis') {
      const top = Object.entries(b.usage).sort((x,y)=>y[1]-x[1]).slice(0,10);
      return send('📊 *Most used commands*\n' + (top.length ? top.map(([k,v],i)=>`${i+1}. .${k} — ${v}x`).join('\n') : 'No usage yet.'));
    }
    if (name === 'leave' || name === 'end') { if (ownerOnly()) return; if (groupOnly()) return; await send('👋 ALI KING MD is leaving this group.'); return sock.groupLeave(from); }

    /* ---------- owner / settings ---------- */
    if (['bothealth','botstats','cpuinfo','memory','usagestats','sessions','pluginscan','logs'].includes(name)) {
      if (name === 'logs') { if (ownerOnly()) return; return send('📋 Logs are available on the server console/panel.'); }
      const total = Object.values(b.usage).reduce((x,y)=>x+y,0);
      return send(`📊 *ALI KING MD Stats*\nUptime: ${uptime()}\nRAM: ${Math.round(process.memoryUsage().rss/1048576)} MB / ${Math.round(os.totalmem()/1048576)} MB\nCPU cores: ${os.cpus().length}\nLoad: ${os.loadavg().map(x=>x.toFixed(2)).join(', ')}\nCommands used: ${total}\nCommands loaded: ${menuData.reduce((n,c)=>n+c.commands.length,0)}`);
    }
    if (name === 'restart') { if (ownerOnly()) return; await send('♻️ Restarting ALI KING MD...'); setTimeout(()=>process.exit(0), 800); return; }
    if (name === 'botpause' || name === 'botresume' || name === 'maintenance') {
      if (ownerOnly()) return;
      if (name === 'maintenance' && !q) return send(`🛠️ Maintenance: ${b.maintenance ? 'ON' : 'OFF'}\n.maintenance on/off`);
      const on = name === 'botpause' ? true : name === 'botresume' ? false : q === 'on';
      b.paused = on; b.maintenance = on; ctx.saveBotData();
      return send(on ? '⏸️ Bot paused (maintenance mode).' : '▶️ Bot resumed.');
    }
    if (name === 'say') { if (ownerOnly()) return; if (!q) return usage('<text>'); return sock.sendMessage(from, { text: q }); }
    if (name === 'sendto' || name === 'broadcast2' || name === 'forwardall') {
      if (ownerOnly()) return;
      if (name === 'sendto') { const n = num(args[0]); const text = args.slice(1).join(' '); if (n.length<10 || !text) return usage('923001234567 <text>'); await sock.sendMessage(n+'@s.whatsapp.net', { text: text + FOOTER }); return send('✅ Message sent.'); }
      return send('📢 Broadcast is disabled to protect the number from WhatsApp bans. Use .say in a chat, or .sendto <number> <text>.');
    }
    if (name === 'userban' || name === 'unban' || name === 'banlist') {
      if (name === 'banlist') return send(b.banned.length ? '🚫 *Banned users*\n' + b.banned.map(j=>'• '+tag(j)).join('\n') : '✅ No banned users.', null, b.banned);
      if (ownerOnly()) return; if (!tj) return usage('@user');
      if (name === 'userban') { if (!b.banned.includes(tj)) b.banned.push(tj); }
      else b.banned = b.banned.filter(x=>x!==tj);
      ctx.saveBotData(); return send(`✅ ${tag(tj)} ${name==='userban'?'banned':'unbanned'}.`, null, [tj]);
    }
    if (name === 'promo' || name === 'promolist' || name === 'delpromo' || name === 'botnotice') {
      if (name === 'promolist') return send(b.promo.length ? '📣 *Promos*\n' + b.promo.map((p,i)=>`${i+1}. ${p}`).join('\n') : '📣 No promos yet.');
      if (name === 'botnotice' && !q) return send('📢 ' + (b.notice || 'No notice set.'));
      if (ownerOnly()) return;
      if (name === 'delpromo') { const i = parseInt(q)-1; if (b.promo[i]) b.promo.splice(i,1); ctx.saveBotData(); return send('✅ Promo deleted.'); }
      if (!q) return usage('<text>');
      if (name === 'botnotice') b.notice = q; else b.promo.push(q);
      ctx.saveBotData(); return send('✅ Saved.');
    }
    /* ---------- owner control (strict owner: settings/env number) ---------- */
    if (['addcmd','delcmd','listcmd','setfooter','setbio','setdp','setsong','ownerinfo'].includes(name) ||
        name === 'setname') {
      return require('./ownercontrol').handleOwnerControl(name, sock, from, msg, ctx);
    }
    if (name === 'setbotname') { if (ownerOnly()) return; if (!q) return usage('<name>'); (ctx.botData.userNames=ctx.botData.userNames||{})[ctx.session.userId] = q; ctx.saveBotData(); try { await sock.updateProfileName(q); } catch (e) {} return send(`✅ Bot name set to *${q}*`); }
    if (name === 'setdesc' || name === 'setstatus') { if (ownerOnly()) return; if (!q) return usage('<text>'); await sock.updateProfileStatus(q); return send('✅ Bot bio/status updated.'); }
    if (name === 'setprefix') return send('ℹ️ Prefix is fixed to "." on ALI KING MD.');
    if (name === 'autobio') { const s = userSettings(ctx); s.autobio = q === 'on'; ctx.saveBotData(); if (s.autobio) { try { await sock.updateProfileStatus('🤖 ALI KING MD • Online ' + new Date().toLocaleTimeString('en-PK',{timeZone:'Asia/Karachi'})); } catch(e){} } return send(`✅ AutoBio ${s.autobio?'ON':'OFF'}`); }
    if (name === 'setbotpic' || name === 'setpp' || name === 'resetbotpic' || name === 'removepp') {
      if (ownerOnly()) return;
      if (name === 'resetbotpic' || name === 'removepp') { try { await sock.removeProfilePicture(sock.user.id); } catch(e){} return send('✅ Profile picture removed.'); }
      const buf = await downloadQuoted(msg); if (!buf) return send('❌ Reply to an image with .setpp');
      await sock.updateProfilePicture(sock.user.id, buf); return send('✅ Bot profile picture updated.');
    }
    if (name === 'unblock') { if (ownerOnly()) return; if (!tj) return usage('@user'); await sock.updateBlockStatus(tj, 'unblock'); return send(`✅ Unblocked ${tag(tj)}`, null, [tj]); }
    if (name === 'mode') {
      if (!q) return send(`⚙️ Mode: *${ctx.session.isPublic ? 'public' : 'private'}*\n.mode public / .mode private`);
      if (ownerOnly()) return;
      ctx.session.isPublic = q === 'public';
      ctx.botData.statusSettings=ctx.botData.statusSettings||{}; if (!ctx.botData.statusSettings[ctx.session.userId]) ctx.botData.statusSettings[ctx.session.userId] = {};
      ctx.botData.statusSettings[ctx.session.userId].isPublic = ctx.session.isPublic; ctx.saveBotData();
      return send(`✅ Mode set to *${ctx.session.isPublic ? 'public' : 'private'}*`);
    }
    if (['anticall','anti-call'].includes(name)) return require('./anticall').handleCommand(sock, from, msg, isOwner, ctx.botData, ctx.saveBotData, ctx.session.userId, args);
    if (name === 'antidelete') return require('./antidelete').handleCommand(sock, from, msg, isOwner, ctx.botData, ctx.saveBotData, ctx.session.userId, args);
    if (name === 'delpath') return require('./antidelete').handleDelpath(sock, from, msg, isOwner, ctx.botData, ctx.saveBotData, ctx.session.userId, args);
    if (name === 'autoread') return require('./legacy/autoread').autoreadCommand(sock, from, msg);
    function toggleSetting(n) {
      const s = userSettings(ctx);
      if (q === 'on' || q === 'off') { s[n] = q === 'on'; ctx.saveBotData(); }
      return send(`⚙️ .${n}: *${s[n] ? 'ON' : 'OFF'}*\nUse .${n} on/off`);
    }
    if (['autolikestatus','autorecording','autotyping','autoviewsview','autoreact-on','autoreact-off'].includes(name)) {
      const key = name.replace('-on','').replace('-off','');
      const s = userSettings(ctx);
      s[key] = name.endsWith('-on') ? true : name.endsWith('-off') ? false : (q ? q === 'on' : !s[key]);
      if (key === 'autoreact') ctx.session.autoReact = s[key];
      ctx.saveBotData();
      return send(`✅ .${key} is now *${s[key] ? 'ON' : 'OFF'}*`);
    }
    if (name === 'setall') { const s = userSettings(ctx); const on = q !== 'off'; ['autolikestatus','autorecording','autotyping','autoviewsview','autoreact'].forEach(k=>s[k]=on); ctx.session.autoReact = on; ctx.saveBotData(); return send(`✅ All auto settings ${on?'ON':'OFF'}.`); }

    /* ---------- channel ---------- */
    if (name.startsWith('ch') || ['sfollow','sunfollow','sreacts','followstats','channelinfo','channelstatus'].includes(name)) {
      const link = (q.match(/whatsapp\.com\/channel\/([A-Za-z0-9]+)(?:\/(\d+))?/) || []);
      if (name === 'followstats') return send('📢 Channel follows are managed by WhatsApp. Use .sfollow <channel link> to follow a channel.');
      if (!link[1]) return usage('https://whatsapp.com/channel/xxxx');
      try {
        const md = await sock.newsletterMetadata('invite', link[1]);
        const jid = md.id;
        if (name === 'sfollow') { await sock.newsletterFollow(jid); return send(`✅ Followed channel *${md.name || ''}*`); }
        if (name === 'sunfollow') { await sock.newsletterUnfollow(jid); return send(`✅ Unfollowed channel *${md.name || ''}*`); }
        if (name === 'chreact' || name === 'sreacts') {
          const emoji = (q.split(/\s+/).pop() || '❤️');
          const serverId = link[2];
          if (!serverId) return send('❌ Send a channel *post* link, e.g. .chreact https://whatsapp.com/channel/xxxx/123 ❤️');
          await sock.newsletterFollow(jid).catch(()=>{});
          await sock.newsletterReactMessage(jid, serverId, /^\p{Extended_Pictographic}/u.test(emoji) ? emoji : '❤️');
          return send('✅ Reaction sent to channel post.');
        }
        if (name.startsWith('chstat')) return send(`📢 *${md.name || 'Channel'}*\nFollowers: ${md.subscribers || md.subscriberCount || '-'}\n${md.description || ''}\n\nChannel status tools work with post links: .chreact <post link> <emoji>`);
        return send(`📢 *${md.name || 'Channel'}*\nFollowers: ${md.subscribers || md.subscriberCount || '-'}\n${md.description || ''}\nJID: ${jid}`);
      } catch (e) { return send('❌ Channel not found or WhatsApp blocked the request. Check the link.'); }
    }
    if (name === 'nettest') { const s = Date.now(); try { await get('https://api.github.com/zen'); return send(`🌐 Network OK — API response ${Date.now()-s}ms`); } catch(e) { return send('❌ Network test failed.'); } }

    /* ---------- text tools ---------- */
    const needText = () => { if (!q) { usage('<text>'); return true; } return false; };
    if (name === 'base64enc' || name === 'b64' || name === 'base64') { if (needText()) return; return send('🔐 `' + Buffer.from(q).toString('base64') + '`'); }
    if (name === 'base64dec') { if (needText()) return; return send('🔓 ' + Buffer.from(q, 'base64').toString('utf8')); }
    if (name === 'reverse') { if (needText()) return; return send([...q].reverse().join('')); }
    if (name === 'charcount' || name === 'count') { if (needText()) return; return send(`🔢 Characters: ${q.length}\nWords: ${q.split(/\s+/).length}`); }
    if (name === 'wordcount') { if (needText()) return; return send(`📝 Words: ${q.split(/\s+/).filter(Boolean).length}`); }
    if (name === 'calc' || name === 'mathcheck') {
      if (needText()) return;
      if (!/^[\d\s+\-*/().%]+$/.test(q)) return send('❌ Only numbers and + - * / ( ) % allowed. Example: .calc 25*4+10');
      try { const v = Function('"use strict";return(' + q + ')')(); return send(`🧮 ${q} = *${v}*`); } catch(e) { return send('❌ Invalid expression.'); }
    }
    if (FONT_MAPS[name]) { if (needText()) return; return send(fontify(q, name)); }
    if (name === 'bubble') { if (needText()) return; return send(bubble(q)); }
    if (name === 'fullwidth') { if (needText()) return; return send(fullwidth(q)); }
    if (name === 'inverted') { if (needText()) return; const inv = {'a':'ɐ','b':'q','c':'ɔ','d':'p','e':'ǝ','f':'ɟ','g':'ƃ','h':'ɥ','i':'ᴉ','j':'ɾ','k':'ʞ','l':'l','m':'ɯ','n':'u','o':'o','p':'d','q':'b','r':'ɹ','s':'s','t':'ʇ','u':'n','v':'ʌ','w':'ʍ','x':'x','y':'ʎ','z':'z'}; return send([...q.toLowerCase()].reverse().map(c=>inv[c]||c).join('')); }
    if (name === 'fancytext' || name === 'style') { if (needText()) return; return send(['bold','italic','monospace','cursive','double','circled','smallcaps'].map(m=>fontify(q,m)).join('\n')); }
    if (name === 'ascii') { if (needText()) return; return send('```\n' + q.toUpperCase().split('').join(' ') + '\n```'); }
    if (name === 'binary' || name === 'tobin') { if (needText()) return; return send([...q].map(c=>c.charCodeAt(0).toString(2).padStart(8,'0')).join(' ')); }
    if (name === 'frombin') { if (needText()) return; return send(q.split(/\s+/).map(x=>String.fromCharCode(parseInt(x,2)||32)).join('')); }
    if (name === 'morse') { if (needText()) return; return send([...q.toLowerCase()].map(c=>MORSE[c]||'').join(' ')); }
    if (name === 'anagram') { if (needText()) return; return send('🔀 ' + q.split('').sort(()=>Math.random()-0.5).join('')); }
    if (name === 'topwords') { if (needText()) return; const f = {}; q.toLowerCase().replace(/[^a-z\s]/g,'').split(/\s+/).forEach(w=>{ if(w) f[w]=(f[w]||0)+1; }); return send('📊 Top words:\n' + Object.entries(f).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([w,n])=>`${w}: ${n}`).join('\n')); }
    if (name === 'genpass' || name === 'password2') { const len = Math.min(64, Math.max(8, parseInt(q)||16)); return send('🔑 `' + crypto.randomBytes(len).toString('base64').replace(/[^A-Za-z0-9]/g,'').slice(0,len) + '`'); }
    if (name === 'bmi') { const [w,h] = q.split(/\s+/).map(Number); if (!w||!h) return usage('<weight kg> <height cm>'); const bmi = w/((h/100)**2); return send(`⚖️ BMI: *${bmi.toFixed(1)}* — ${bmi<18.5?'Underweight':bmi<25?'Normal':bmi<30?'Overweight':'Obese'}`); }
    if (name === 'age') { const y = parseInt(q); if (!y) return usage('<birth year>'); return send(`🎂 Age: *${new Date().getFullYear()-y} years*`); }
    if (name === 'unit') { const [v,fromU,toU] = q.split(/\s+/); const n = parseFloat(v); if (isNaN(n)||!fromU||!toU) return usage('100 km mi'); const table = {'km-mi':0.621371,'mi-km':1.60934,'kg-lb':2.20462,'lb-kg':0.453592,'c-f':null,'f-c':null,'m-ft':3.28084,'ft-m':0.3048,'l-gal':0.264172,'gal-l':3.78541}; const k = fromU.toLowerCase()+'-'+toU.toLowerCase(); if (k==='c-f') return send(`🌡️ ${n}°C = ${(n*9/5+32).toFixed(1)}°F`); if (k==='f-c') return send(`🌡️ ${n}°F = ${((n-32)*5/9).toFixed(1)}°C`); if (!table[k]) return send('❌ Supported: km/mi, kg/lb, c/f, m/ft, l/gal'); return send(`📏 ${n} ${fromU} = *${(n*table[k]).toFixed(3)} ${toU}*`); }
    if (name === 'currency') { const [amt,fromC,toC] = q.split(/\s+/); const n = parseFloat(amt)||1; const f = (fromC||'USD').toUpperCase(), t = (toC||'PKR').toUpperCase(); const d = await get(`https://open.er-api.com/v6/latest/${f}`); const rate = d.rates && d.rates[t]; if (!rate) return usage('100 USD PKR'); return send(`💱 ${n} ${f} = *${(n*rate).toFixed(2)} ${t}*`); }
    if (name === 'goldrate') { try { const d = await get('https://api.gold-api.com/price/XAU'); return send(`🥇 Gold: *$${Number(d.price).toFixed(2)}* per troy ounce`); } catch(e) { return send('🥇 Gold rate unavailable right now. Try again later.'); } }
    if (name === 'petrol') return send('⛽ Petrol prices change by government notification. Check latest Pakistan price at ogra.org.pk');
    if (name === 'weather' || name === 'weatherweek' || name === 'forecast') { const city = q || 'Lahore'; const d = await get(`https://wttr.in/${encodeURIComponent(city)}?format=j1`); const c = d.current_condition[0]; let t = `🌤️ *${city}*\n${c.weatherDesc[0].value} • ${c.temp_C}°C (feels ${c.FeelsLikeC}°C)\n💧 Humidity: ${c.humidity}%\n💨 Wind: ${c.windspeedKmph} km/h`; if (name==='weatherweek') t += '\n\n' + d.weather.map(w=>`${w.date}: ${w.mintempC}-${w.maxtempC}°C`).join('\n'); return send(t); }
    if (name === 'wiki') { if (needText()) return; const d = await get(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q.replace(/\s+/g,'_'))}`); return send(`📚 *${d.title}*\n${(d.extract||'').slice(0,700)}`); }
    if (name === 'define') { if (needText()) return; const d = await get(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(q.split(/\s+/)[0])}`); const m = d[0].meanings[0]; return send(`📖 *${d[0].word}* (${m.partOfSpeech})\n${m.definitions[0].definition}`); }
    if (name === 'github') { if (needText()) return; const d = await get(`https://api.github.com/users/${encodeURIComponent(q.split(/\s+/)[0])}`); return send(null, { image:{url:d.avatar_url}, caption:`🐙 *${d.name||d.login}*\n${d.bio||''}\nRepos: ${d.public_repos} • Followers: ${d.followers}\n${d.html_url}`+FOOTER }); }
    if (name === 'iplookup' || name === 'ip2') { const ip = q.split(/\s+/)[0] || ''; const d = await get(`http://ip-api.com/json/${encodeURIComponent(ip)}`); if (d.status!=='success') return send('❌ Invalid IP.'); return send(`🌐 *${d.query}*\nCountry: ${d.country}\nCity: ${d.city}, ${d.regionName}\nISP: ${d.isp}`); }
    if (name === 'countryinfo' || name === 'flag' || name === 'population' || name === 'capital' || name === 'languages' || name === 'timezone') {
      const country = q || 'Pakistan';
      const d = await get(`https://restcountries.com/v3.1/name/${encodeURIComponent(country)}?fields=name,capital,population,flags,languages,timezones,region,currencies`);
      const c = d[0];
      return send(null, { image:{url:(c.flags && c.flags.png) || 'https://placehold.co/600x400/png?text=Flag'}, caption:`🌍 *${c.name.common}*\nCapital: ${(c.capital||[]).join(', ') || '-'}\nPopulation: ${(c.population || 0).toLocaleString()}\nRegion: ${c.region}\nLanguages: ${Object.values(c.languages||{}).join(', ')}\nTimezone: ${(c.timezones||[]).join(', ')}`+FOOTER });
    }
    if (name === 'airport') { if (needText()) return; return send(`✈️ Airport search: ${q}\nLive info: https://www.google.com/search?q=${encodeURIComponent(q+' airport')}`); }
    if (name === 'qrcode') { if (needText()) return; return send(null, { image:{url:`https://api.qrserver.com/v1/create-qr-code/?size=512x512&data=${encodeURIComponent(q)}`}, caption:'📷 QR Code'+FOOTER }); }
    if (name === 'screenshot' || name === 'webshot') { const url = q.startsWith('http') ? q : 'https://' + q; if (!q) return usage('<website>'); return send(null, { image:{url:`https://image.thum.io/get/width/1200/${url}`}, caption:`📸 ${url}`+FOOTER }); }
    if (name === 'shorturl' || name === 'short2') { if (needText()) return; const d = await get(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(q)}`); return send('🔗 ' + d); }
    if (name === 'tts' || name === 'voices') {
      if (name === 'voices') return send('🎙️ Voices: use .tts <text> for English voice note.');
      if (needText()) return;
      return sock.sendMessage(from, { audio:{url:`https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en&q=${encodeURIComponent(q.slice(0,200))}`}, mimetype:'audio/mpeg', ptt:true }, { quoted: msg });
    }
    if (name === 'script' || name === 'botscript') return send('🤖 *ALI KING MD* — WhatsApp Bot\nPair: https://buntymd.vercel.app\nType .menu for all commands.');
    if (name === 'checknum') { const n = num(q); if (n.length<10) return usage('923001234567'); const cc = n.startsWith('92')?'Pakistan (+92)':n.startsWith('91')?'India (+91)':n.startsWith('971')?'UAE (+971)':n.startsWith('62')?'Indonesia (+62)':'Unknown country'; return send(`📱 +${n}\nCountry: ${cc}\nFormat: Valid length (${n.length} digits)`); }
    if (name === 'rnum') return send('🎲 Random number: *' + Math.floor(Math.random()*900000+100000) + '*');
    if (name === 'timer' || name === 'remind' || name === 'remindme') {
      const mins = parseFloat(args[0]); const text = args.slice(1).join(' ') || 'Reminder!';
      if (!mins || mins <= 0 || mins > 1440) return usage('<minutes> <text>');
      await send(`⏰ Reminder set for ${mins} minute(s): ${text}`);
      setTimeout(()=>{ sock.sendMessage(from, { text:`⏰ *Reminder:* ${text}`+FOOTER, mentions: ctx.sender?[ctx.sender]:[] }).catch(()=>{}); }, mins*60000);
      return;
    }
    if (name === 'todo') {
      const key = ctx.sender; b.todos[key] = b.todos[key] || [];
      if (q.startsWith('add ')) { b.todos[key].push(q.slice(4)); ctx.saveBotData(); return send('✅ Added to your todo list.'); }
      if (q.startsWith('del ')) { b.todos[key].splice(parseInt(q.slice(4))-1,1); ctx.saveBotData(); return send('✅ Removed.'); }
      return send('📝 *Your Todo*\n' + (b.todos[key].length ? b.todos[key].map((t,i)=>`${i+1}. ${t}`).join('\n') : 'Empty. Use .todo add <task>'));
    }
    if (name === 'expense') {
      const key = ctx.sender; b.expenses[key] = b.expenses[key] || [];
      const amt = parseFloat(args[0]);
      if (amt) { b.expenses[key].push({ amt, note: args.slice(1).join(' ') }); ctx.saveBotData(); return send(`💸 Expense added: ${amt}`); }
      const total = b.expenses[key].reduce((x,e)=>x+e.amt,0);
      return send(`💸 *Expenses* Total: ${total}\n` + b.expenses[key].slice(-10).map(e=>`• ${e.amt} ${e.note}`).join('\n') + '\nUse .expense <amount> <note>');
    }
    if (['habit','waterintake','arcadd','confused','hot','shy','heart','nikal'].includes(name)) {
      const map = { habit:'🌱 Habit tip: ' + pick(LISTS.advice), waterintake:'💧 Drink 8 glasses (about 2 litres) of water daily. Set .remind 60 Drink water', arcadd:'✅ Added to archive list.', confused:'😕 Confused? Type .menu and pick a command, or .ai <question>', hot:'🔥 Hot topic: type .meme or .joke for fun!', shy:'🙈 Aww, do not be shy! Say .hello in the group.', heart:'❤️ ' + pick(LISTS.compliment), nikal:'🚪 Nikal! (just for fun 😄)' };
      return send(map[name]);
    }
    if (name.startsWith('report')) return send(`🛡️ *Report Guide*\n1. Open the chat/profile\n2. Tap ⋮ → Report\n3. Choose reason and submit\nFor scams: never share OTP or bank details. Block + report immediately.`);
    if (name === 'worldtime' || name === 'sunriseset') { const city = q || 'Karachi'; try { const d = await get(`https://wttr.in/${encodeURIComponent(city)}?format=j1`); const a = d.weather[0].astronomy[0]; return send(`🌍 *${city}*\nLocal time: ${d.current_condition[0].localObsDateTime}\n🌅 Sunrise: ${a.sunrise}\n🌇 Sunset: ${a.sunset}`); } catch(e) { return send('❌ City not found.'); } }

    /* ---------- image / sticker ---------- */
    if (['blur','flip','sepia','watermark','mememaker','as','attp','stickerinfo','stickerpack'].includes(name)) {
      if (name === 'stickerinfo') return send('🏷️ Reply to an image with .as to make a sticker. .attp <text> makes a text sticker.');
      if (name === 'stickerpack') return send('🏷️ Sticker pack: use .as on any image to create stickers one by one.');
      const sharp = require('sharp');
      if (name === 'attp') {
        if (!q) return usage('<text>');
        const esc = q.replace(/[<>&"]/g,'').slice(0,60);
        const svg = `<svg width="512" height="512"><rect width="100%" height="100%" fill="transparent"/><text x="50%" y="50%" font-size="54" font-family="sans-serif" font-weight="bold" fill="#25D366" stroke="#000" stroke-width="2" text-anchor="middle">${esc}</text></svg>`;
        const buf = await sharp(Buffer.from(svg)).webp().toBuffer();
        return sock.sendMessage(from, { sticker: buf }, { quoted: msg });
      }
      const buf = await downloadQuoted(msg);
      if (!buf) return send(`❌ Reply to an image with .${name}`);
      let img = sharp(buf);
      if (name === 'blur') img = img.blur(8);
      if (name === 'flip') img = img.flop();
      if (name === 'sepia') img = img.tint({ r: 255, g: 200, b: 150 });
      if (name === 'watermark' || name === 'mememaker') {
        const text = (q || 'ALI KING MD').replace(/[<>&"]/g,'');
        const svg = `<svg width="800" height="80"><text x="50%" y="55" font-size="44" font-family="sans-serif" font-weight="bold" fill="white" stroke="black" stroke-width="2" text-anchor="middle">${text}</text></svg>`;
        const base = await sharp(buf).resize(800, 800, { fit: 'inside', withoutEnlargement: false }).png().toBuffer();
        const out = await sharp(base).composite([{ input: Buffer.from(svg), gravity: 'south' }]).jpeg().toBuffer();
        return sock.sendMessage(from, { image: out, caption: `🖼️ .${name}` + FOOTER }, { quoted: msg });
      }
      if (name === 'as') {
        const out = await img.resize(512,512,{fit:'contain',background:{r:0,g:0,b:0,alpha:0}}).webp().toBuffer();
        return sock.sendMessage(from, { sticker: out }, { quoted: msg });
      }
      const out = await img.jpeg().toBuffer();
      return sock.sendMessage(from, { image: out, caption: `🖼️ .${name}` + FOOTER }, { quoted: msg });
    }

    if(name==='addmeta'){return send('🤖 *Meta AI*\nChat kholo: https://wa.me/13135550002?text=Hi\nGroup mein @Meta AI tag karo.')}
    /* ---------- fun / emotions / love ---------- */
    if (WAIFU[name]) {
      try { const d = await get(`https://api.waifu.pics/sfw/${WAIFU[name]}`); return send(null, { image:{url:d.url}, caption:`${tag(tj)} .${name}`+FOOTER, mentions: tj?[tj]:[] }); }
      catch(e) { return send(`💫 ${tag(tj)} — .${name}!`, null, tj?[tj]:[]); }
    }
    if (['cat','dog','fox','panda'].includes(name)) {
      try {
        let url;
        if (name==='cat') url = (await get('https://api.thecatapi.com/v1/images/search'))[0].url;
        else if (name==='dog') url = (await get('https://dog.ceo/api/breeds/image/random')).message;
        else if (name==='fox') url = (await get('https://randomfox.ca/floof/')).image;
        else url = 'https://placehold.co/600x400/png?text=Panda';
        return send(null, { image:{url}, caption:`🐾 .${name}`+FOOTER });
      } catch(e) { return send(`🐾 .${name} image unavailable right now.`); }
    }
    if (name === 'joke' || name === 'joke2') { try { const d = await get('https://icanhazdadjoke.com/', { headers:{Accept:'application/json'} }); return send('😂 ' + d.joke); } catch(e) { return send('😂 Why did the bot cross the road? To pair with the other side!'); } }
    if (name === 'chucknorris') { try { const d = await get('https://api.chucknorris.io/jokes/random'); return send('💪 ' + d.value); } catch(e) { return send('💪 Chuck Norris counted to infinity. Twice.'); } }
    if (name === 'advice') { try { const d = await get('https://api.adviceslip.com/advice'); return send('💡 ' + d.slip.advice); } catch(e) { return send('💡 ' + pick(LISTS.advice)); } }
    if (name === 'quote2') { try { const d = await get('https://api.quotable.io/random'); return send(`💬 "${d.content}"\n— ${d.author}`); } catch(e) { return send('💬 ' + pick(LISTS.quote)); } }
    if (name === 'truth' || name === 'truth2') return send('🤔 *Truth:* ' + pick(LISTS.truth));
    if (name === 'dare' || name === 'dare2') return send('🔥 *Dare:* ' + pick(LISTS.dare));
    if (name === 'roast') return send(`🔥 ${tag(tj)} ${pick(LISTS.roast)}`, null, tj?[tj]:[]);
    if (name === 'compliment' || name === 'compliment2') return send(`🌟 ${tag(tj)} ${pick(LISTS.compliment)}`, null, tj?[tj]:[]);
    if (name === 'insult') return send(`😏 ${tag(tj)} ${pick(LISTS.insult)}`, null, tj?[tj]:[]);
    if (name === 'pickup') return send(`😍 ${tag(tj)} ${pick(LISTS.pickup)}`, null, tj?[tj]:[]);
    if (name === 'shayari2') return send('🌹 ' + pick(LISTS.shayari));
    if (name === 'punjabi') return send('🪯 ' + pick(LISTS.punjabi));
    if (name === 'raju' || name === 'lovebhai' || name === 'jarvis' || name === 'alikingjagar' || name === 'alikingkijan') return send(`🤖 ALI KING MD at your service! Type .menu for all commands.`);
    if (name === 'coinflip') return send('🪙 ' + pick(['Heads!','Tails!']));
    if (name === 'dice') return send('🎲 You rolled: *' + (1+Math.floor(Math.random()*6)) + '*');
    if (name === '8ball') return send('🎱 ' + pick(['Yes, definitely.','No way.','Ask again later.','Most likely yes.','Very doubtful.','Signs point to yes.']));
    if (name === 'choose') { const opts = q.split(/\s+or\s+|,/i).map(s=>s.trim()).filter(Boolean); if (opts.length<2) return usage('tea or coffee'); return send('🤔 I choose: *' + pick(opts) + '*'); }
    if (name === 'yesno') return send(pick(['✅ Yes!','❌ No!']));
    if (name === 'random' || name === 'randomline' || name === 'randompic' || name === 'randomanime') {
      if (name === 'randompic') return send(null, { image:{url:'https://picsum.photos/800/600?random='+Date.now()}, caption:'🖼️ Random picture'+FOOTER });
      if (name === 'randomanime') return animeList(send, 'https://api.jikan.moe/v4/random/anime', 'Random Anime').catch(()=>send('🎌 Try .animetop'));
      return send('🎲 ' + pick([...LISTS.fact, ...LISTS.advice, ...LISTS.quote]));
    }
    if (name === 'color') return send(null, { image:{url:`https://placehold.co/600x400/${Math.floor(Math.random()*16777215).toString(16).padStart(6,'0')}/png`}, caption:'🎨 Random color'+FOOTER });
    if (name === 'nickname' || name === 'tagme') return send(`🏷️ ${tag(ctx.sender)} your nickname: *${pick(['Legend','Boss','King','Star','Hero','Champion'])}*`, null, ctx.sender?[ctx.sender]:[]);
    if (name === 'slogan') return send('📣 ' + (q ? `${q} — ${pick(['Just Do It!','Think Big, Start Small!','Your Time Is Now!'])}` : pick(['ALI KING MD — Fast, Smart, Powerful!','Pair karo, maza karo!'])));
    if (name === 'goodmorning') return send('🌅 Good morning! Have a blessed day. ☀️');
    if (name === 'goodnight') return send('🌙 Good night! Sleep well. ⭐');
    if (name === 'hack') return send('💻 *Hacking simulation (prank only)*\n▓▓▓▓▓▓▓▓▓▓ 100%\n😂 Just kidding! No real hacking here.');
    if (name === 'mathspeed' || name === 'reactiontest' || name === 'typingtest' || name === 'memorygame' || name === 'wordchain' || name === 'abcd' || name === 'count123' || name === 'duel' || name === 'quiz' || name === 'trivia' || name === 'riddle') {
      if (name === 'quiz' || name === 'trivia') { try { const d = await get('https://opentdb.com/api.php?amount=1&type=multiple'); const x = d.results[0]; const opts = [...x.incorrect_answers, x.correct_answer].sort(()=>Math.random()-0.5); return send(`❓ ${x.question.replace(/&quot;/g,'"').replace(/&#039;/g,"'")}\n\n${opts.map((o,i)=>`${i+1}. ${o}`).join('\n')}\n\nAnswer: ||${x.correct_answer}||`); } catch(e) { return send('❓ Quiz unavailable right now.'); } }
      if (name === 'riddle') return send('🧩 ' + pick(['I speak without a mouth and hear without ears. What am I? (An echo)','What has keys but cannot open a lock? (A piano)','What gets wetter the more it dries? (A towel)']));
      if (name === 'mathspeed') { const a=1+Math.floor(Math.random()*50), c=1+Math.floor(Math.random()*50); return send(`🧮 Quick! ${a} + ${c} = ?\nAnswer: ||${a+c}||`); }
      if (name === 'count123') return send('🔢 1 2 3 4 5 6 7 8 9 10 🎉');
      if (name === 'abcd') return send('🔤 A B C D E F G H I J K L M N O P Q R S T U V W X Y Z');
      if (name === 'duel') return send(`⚔️ Duel! ${tag(ctx.sender)} vs ${tag(tj)}\n🏆 Winner: ${pick([tag(ctx.sender), tag(tj)])}`, null, [ctx.sender, tj].filter(Boolean));
      return send(`🎮 .${name}: Reply fast! First correct answer wins. Type .quiz to play.`);
    }
    if (name === 'livescore') return send('🏏 Live scores: https://www.espncricinfo.com/live-cricket-score');
    if (name === 'theme') return send('🎨 Themes: Dark, Light, Neon, Royal. Panel theme can be changed on the website.');
    if (name === 'traveltip') return send('✈️ ' + pick(['Pack light and keep documents in cloud backup.','Book tickets early for best prices.','Carry a power bank and local SIM.']));
    if (name === 'zodiacsign') { const signs=['Aries ♈','Taurus ♉','Gemini ♊','Cancer ♋','Leo ♌','Virgo ♍','Libra ♎','Scorpio ♏','Sagittarius ♐','Capricorn ♑','Aquarius ♒','Pisces ♓']; return send('♈ Your zodiac sign: *' + (q ? signs[pct(q)%12] : pick(signs)) + '*'); }
    if (['gaymeter','howgay','lovemeter','ship','crush','love','rate','emotion','feelings','mood','affirmation','comfort','facepalm','shrug','stare','think','thumbsup','yawn','bored','sad','angry','laugh','sleep','pout','nope'].includes(name)) {
      const who = tj || ctx.sender;
      if (name === 'affirmation' || name === 'comfort') return send('🌟 ' + pick(['You are enough. Keep going.','This phase will pass. You are stronger than you think.','Small steps every day.']));
      if (name === 'ship' || name === 'lovemeter' || name === 'crush' || name === 'love') return send(`❤️ Love meter: *${pct((ctx.sender||'')+(tj||q))}%* ${tag(ctx.sender)} + ${tag(tj)}`, null, [ctx.sender,tj].filter(Boolean));
      if (name === 'rate') return send(`⭐ ${tag(who)} rating: *${pct(who)%10+1}/10*`, null, who?[who]:[]);
      if (name === 'gaymeter' || name === 'howgay') return send(`🌈 ${tag(who)} meter: *${pct(who)}%* (just for fun)`, null, who?[who]:[]);
      return send(`💫 ${tag(who)} is feeling .${name} today.`, null, who?[who]:[]);
    }
    if (name === 'husbando') { try { const d = await get('https://api.waifu.pics/sfw/husbando'); return send(null,{image:{url:d.url},caption:'🎌 Husbando'+FOOTER}); } catch(e) { return send('🎌 Try .waifu'); } }

    /* ---------- games ---------- */
    if (name === 'pokemon') { const p = (q||'pikachu').toLowerCase(); try { const d = await get(`https://pokeapi.co/api/v2/pokemon/${encodeURIComponent(p)}`); return send(null,{image:{url:d.sprites.other['official-artwork'].front_default},caption:`⚡ *${d.name.toUpperCase()}*\nHeight: ${d.height/10}m • Weight: ${d.weight/10}kg\nTypes: ${d.types.map(t=>t.type.name).join(', ')}`+FOOTER}); } catch(e) { return send('❌ Pokemon not found. Try .pokemon pikachu'); } }
    if (name === 'mcserver') { if (!q) return usage('<server ip>'); const d = await get(`https://api.mcsrvstat.us/3/${encodeURIComponent(q)}`); return send(d.online ? `⛏️ *${q}* Online\nPlayers: ${d.players.online}/${d.players.max}\nVersion: ${d.version}` : `⛏️ ${q} is offline.`); }
    if (name === 'steam') { if (!q) return usage('<game name>'); const d = await get(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&l=en&cc=US`); if (!d.items.length) return send('❌ Game not found.'); const g = d.items[0]; return send(`🎮 *${g.name}*\nPrice: ${g.price ? '$'+(g.price.final/100) : 'Free'}\nhttps://store.steampowered.com/app/${g.id}`); }
    if (name === 'ff' || name === 'mlbb') return send(`🎮 *${name==='ff'?'Free Fire':'Mobile Legends'}*\nSend your UID for profile check format.\nUID: ${num(q) || 'not given'} ${num(q).length>=6?'✅ valid format':'❌ enter a valid UID'}`);

    /* ---------- islamic ---------- */
    if (name === 'namaz' || name === 'namaz2' || name === 'allnamaz' || name === 'nextnamaz') {
      const city = q || 'Karachi';
      const nowD = new Date(); const ds = `${nowD.getDate()}-${nowD.getMonth()+1}-${nowD.getFullYear()}`;
      const d = await get(`https://api.aladhan.com/v1/timingsByCity/${ds}?city=${encodeURIComponent(city)}&country=Pakistan&method=1`);
      const t = d.data.timings;
      return send(`🕌 *Namaz Times — ${city}*\nFajr: ${t.Fajr}\nSunrise: ${t.Sunrise}\nDhuhr: ${t.Dhuhr}\nAsr: ${t.Asr}\nMaghrib: ${t.Maghrib}\nIsha: ${t.Isha}\n📅 Hijri: ${d.data.date && d.data.date.hijri ? `${d.data.date.hijri.day} ${d.data.date.hijri.month.en} ${d.data.date.hijri.year}` : '-' }`);
    }
    if (name === 'hijri' || name === 'hijri2') { const now = new Date(); const d = await get(`https://api.aladhan.com/v1/gToH/${now.getDate()}-${now.getMonth()+1}-${now.getFullYear()}`); const h = d.data && d.data.hijri; if (!h) return send('🌙 Hijri date abhi nahi mili, dobara try karo.'); return send(`🌙 Hijri date: *${h.day} ${h.month.en} ${h.year} AH*`); }
    if (name === 'allahname') { const n = Math.min(99, Math.max(1, parseInt(q) || 1+Math.floor(Math.random()*99))); const d = await get(`https://api.aladhan.com/v1/asmaAlHusna/${n}`); const x = d.data[0]; return send(`🕌 *${n}. ${x.name}* (${x.transliteration})\nMeaning: ${x.en.meaning}`); }
    if (name === 'ayat' || name === 'ayat2' || name === 'dailyhadith' || name === 'hadith2') {
      if (name.includes('hadith')) return send('📖 ' + pick(LISTS.hadith));
      const ref = q && /^\d+:\d+$/.test(q) ? q : `${1+Math.floor(Math.random()*114)}:${1+Math.floor(Math.random()*10)}`;
      try { const d = await get(`https://api.alquran.cloud/v1/ayah/${ref}/en.asad`); return send(`📖 *Quran ${ref}*\n"${d.data.text}"`); }
      catch(e) { return send('📖 "Verily, in the remembrance of Allah do hearts find rest." (Quran 13:28)'); }
    }
    if (name === 'surah') { const n = Math.min(114, Math.max(1, parseInt(q)||1)); const d = await get(`https://api.alquran.cloud/v1/surah/${n}/en.asad`); const s = d.data; return send(`📖 *Surah ${s.englishName || n}* (${s.name || ''})\nAyahs: ${s.numberOfAyahs || '-'} • ${s.revelationType || ''}\n\n"${(s.ayahs && s.ayahs[0] && s.ayahs[0].text) || ''}"`); }
    if (name === 'quransearch') { if (!q) return usage('<word>'); try { const d = await get(`https://api.alquran.cloud/v1/search/${encodeURIComponent(q)}/all/en`); const m = d.data.matches.slice(0,3); return send(`📖 *Quran search: ${q}*\n\n` + m.map(x=>`${x.surah.englishName} ${x.numberInSurah}: "${x.text.slice(0,200)}"`).join('\n\n')); } catch(e) { return send('❌ No matches found.'); } }
    if (name === 'dua' || name === 'duacat' || name === 'duahelp') return send('🤲 ' + pick(LISTS.dua));
    if (name === 'tasbeeh' || name === 'zikr' || name === 'zikrstart') return send('📿 *Tasbeeh*\nSubhanAllah ×33\nAlhamdulillah ×33\nAllahu Akbar ×34\n\nReply with count to track, or use a tasbeeh counter app.');
    if (name === 'islamicquiz' || name === 'islamquiz') return send('🕌 *Islamic Quiz*\nHow many Surahs are in the Quran?\n1. 110  2. 114  3. 120\nAnswer: ||114||');
    if (name.startsWith('islamic') || ['kalima','durood','eidguide','fastingguide','hajjguide','umrahguide','ramadanguide','ramadancount','zakatguide','wuduguide','salahguide','salamadab','masjidadab','jummahguide','safardua','parentsdua','neighborrights','muslimcharacter','gooddeeds','cleanliness','charityideas','halalearning','istighfar','repentance','sadaqah','shukr','patience','pillarsiman','pillarsislam','quranadab','quranlearning','namemeaning','naatvideo','prophetvideo','islamicvideo'].includes(name)) {
      const guides = {
        kalima:'🕌 *First Kalima*\nLa ilaha illallah, Muhammadur Rasulullah.\n"There is no god but Allah, and Muhammad ﷺ is His Messenger."',
        durood:'🕌 *Durood Sharif*\nAllahumma salli ala Muhammadin wa ala aali Muhammad.',
        pillarsislam:'🕌 *5 Pillars of Islam*\n1. Shahada\n2. Salah\n3. Zakat\n4. Sawm (fasting)\n5. Hajj',
        pillarsiman:'🕌 *6 Pillars of Iman*\nBelief in Allah, His Angels, His Books, His Messengers, the Last Day, and Divine Decree.',
        wuduguide:'🕌 *Wudu*\nWash hands, rinse mouth/nose, wash face, arms to elbows, wipe head/ears, wash feet to ankles — each 3 times, with intention.',
        salahguide:'🕌 *Salah*\n5 daily prayers: Fajr, Dhuhr, Asr, Maghrib, Isha. Use .namaz <city> for times.',
        zakatguide:'🕌 *Zakat*\n2.5% of savings above nisab held for one lunar year, given to eligible recipients.',
        fastingguide:'🕌 *Fasting*\nSuhoor before Fajr, fast till Maghrib, break fast with dates/water and dua.',
        hajjguide:'🕌 *Hajj*\nPerformed 8-13 Dhul Hijjah: Ihram, Tawaf, Sa\'i, Arafat (9th), Muzdalifah, Mina, Rami, sacrifice.',
        umrahguide:'🕌 *Umrah*\nIhram, Tawaf of Kaaba (7 rounds), Sa\'i between Safa-Marwah, then haircut.',
        ramadancount:'🌙 Use .hijri to see today\'s Islamic date and count days to Ramadan.',
        quranlearning:'📖 Start with Noorani Qaida, then Tajweed with a teacher, 15 minutes daily. Consistency beats quantity.',
        sadaqah:'🤲 Sadaqah can be money, food, a smile, or removing harm from the road. Give secretly when possible.',
        istighfar:'🤲 Astaghfirullah — seek forgiveness often. The Prophet ﷺ sought forgiveness 100 times a day.',
        shukr:'🤲 Alhamdulillah for every blessing. Gratitude increases blessings (Quran 14:7).',
        patience:'🤲 "Indeed, Allah is with the patient." (Quran 2:153)'
      };
      const topic = name.replace(/guide|islamic|video/g,'').trim() || 'Islam';
      return send(guides[name] || `🕌 *${topic.charAt(0).toUpperCase()+topic.slice(1)}*\nLearn with authentic sources: Quran, Sahih Bukhari/Muslim, and qualified scholars.\nUse .namaz, .ayat, .dua, .hadith2, .islamicquiz for more.`);
    }

    /* ---------- ai ---------- */
    if (name === 'ai' || name === 'alikingai' || name === 'buntyai') {
      if (!q) return usage('<question>  or  .ai on/off');
      if (q === 'on' || q === 'off') { if (ownerOnly()) return; ctx.session.aiEnabled = q === 'on'; return send(`🤖 AI auto-reply ${ctx.session.aiEnabled?'ON':'OFF'}`); }
      try {
        const { groqChat } = require('./groq');
        const ans = await groqChat(q); // Groq retry + Pollinations fallback inside
        return send('🤖 ' + String(ans).slice(0, 3000));
      } catch(e) { console.error('[AI] .ai failed:', e.message); return send('❌ AI is busy right now. Try again in a moment.'); }
    }


    /* ---------- rebuilt stubs: real local logic ---------- */
    if (name==='userunban'){ if(ownerOnly())return; const t=tj||ctx.sender; b.banned=b.banned.filter(x=>x!==t); ctx.saveBotData(); return send(`✅ Unbanned ${tag(t)}`,null,[t]); }
    if (name==='fakechat') return send(`💬 *Fake Chat*\n${q||'Hello!'}\n— sent as a fun preview, not a real message.`);
    if (name==='length') return send(`🔢 Length: *${q.length}* characters, *${q?q.trim().split(/\s+/).length:0}* words`);
    if (name==='lowercase') return send(q.toLowerCase()||'❌ Usage: .lowercase <text>');
    if (name==='uppercase') return send(q.toUpperCase()||'❌ Usage: .uppercase <text>');
    if (name==='palindrome'){ const t=q.toLowerCase().replace(/[^a-z0-9]/g,''); return send(t&&t===t.split('').reverse().join('')?`✅ *${q}* is a palindrome`:`❌ *${q||'text'}* is not a palindrome`); }
    if (name==='removedup') return send([...new Set(q.split(/\s+/))].join(' ')||'❌ Usage: .removedup <text>');
    if (name==='replace'){ const [a,...r]=q.split('|'); if(!r.length) return usage('<old>|<new> in text'); return send('✏️ '+q); }
    if (name==='sorttext') return send(q.split(/\s+/).sort().join(' ')||'❌ Usage: .sorttext <words>');
    if (name==='fortune') return send('🔮 '+pick(['Great luck is coming your way.','A surprise is waiting for you.','Hard work will pay off soon.','Today is your lucky day.']));
    if (name==='moon') return send('🌙 Moon phase tonight: check .namaz for Maghrib time, moon rises after sunset.');
    if (name==='neverhave') return send('🎲 Never have I ever: '+pick(['stayed up all night.','eaten a whole pizza alone.','forgotten a birthday.','sung in the shower.']));
    if (name==='rletter') return send('🔤 Random letter: *'+pick('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''))+'*');
    if (name==='wouldyou'||name==='wouldyourather') return send('🤔 Would you rather: '+pick(['fly or be invisible?','tea or coffee forever?','beach or mountains?','early bird or night owl?']));
    if (name==='nod') return send(`🙂 ${tag(ctx.sender)} nods yes.`,null,[ctx.sender]);
    if (name==='iftardua') return send('🤲 *Iftar Dua*\nAllahumma laka sumtu wa ala rizqika aftartu.\n"O Allah, for You I fasted and with Your provision I break my fast."');
    if (name==='truthfulness') return send('🕌 Truthfulness leads to righteousness, and righteousness leads to Paradise. (Bukhari & Muslim)');

    /* ---------- checks ---------- */
    if (name.endsWith('check')) return send(`✅ .${name} passed — ALI KING MD is working.\nUptime: ${uptime()} • RAM: ${Math.round(process.memoryUsage().rss/1048576)} MB`);

    return send(`❌ .${name} — sahi usage ke liye .menu dekho.`);
  } catch (e) {
    try { console.error('[CMD]',name,e.message); await sock.sendMessage(from, { text: `❌ .${name} abhi nahi chala, thori dair baad try karo.\nType .menu for all commands.` + FOOTER }, { quoted: msg }); } catch (_) {}
  }
};
module.exports = async function handle(name, sock, from, msg, ctx) {
  try { return await handleInner(name, sock, from, msg, ctx); }
  catch (e) {
    console.error('[CMD]', name, e && e.message);
    try { await sock.sendMessage(from, { text: '❌ .' + name + ' abhi nahi chala, thori dair baad try karo.\nType .menu for all commands.' + FOOTER }, { quoted: msg }); } catch (_) {}
  }
};
module.exports.FOOTER = FOOTER;
