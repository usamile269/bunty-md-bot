'use strict';
/* ALI KING MD — Owner WhatsApp control (strict owner only).
   .addcmd/.delcmd/.listcmd dynamic commands, .setfooter, .setname,
   .setbio, .setdp, .setsong (menu audio), .ownerinfo.
   Sab botData mein save hota hai (Mongo + file fallback via saveBotData). */
const settings = require('../settings');
const menuData = require('./menuData.json');
const footerLib = require('./footer');
const { CHANNEL_LINK } = require('./channelreact');

const digits = s => String(s || '').replace(/\D/g, '');
const ownerDigits = () => digits(process.env.OWNER_NUMBER || settings.ownerNumber || '923065564342');

/* Strict owner: sirf settings/env wala owner number.
   - sender / participantAlt / remoteJidAlt number match, ya
   - apni hi chat se bheja (fromMe) aur paired number hi owner hai. */
function isStrictOwner(sock, msg, ctx) {
  const owner = ownerDigits();
  if (!owner) return false;
  const key = (msg && msg.key) || {};
  const candidates = [
    ctx && ctx.sender, key.participant, key.participantAlt, key.remoteJidAlt,
  ];
  for (const c of candidates) {
    if (c && String(c).endsWith('@s.whatsapp.net') && digits(String(c).split('@')[0]) === owner) return true;
  }
  if (key.fromMe && sock && sock.user && sock.user.id) {
    if (digits(String(sock.user.id).split('@')[0].split(':')[0]) === owner) return true;
  }
  return false;
}

function ensureStore(botData) {
  botData.dynamicCmds = botData.dynamicCmds || {};
  if (!('customFooter' in botData)) botData.customFooter = null;
  if (!('menuSong' in botData)) botData.menuSong = null;
  return botData;
}

/* botData se footer sync (startup / Mongo load / har command par). */
function syncFooter(botData) {
  ensureStore(botData || {});
  footerLib.setCustomFooter(botData && botData.customFooter ? botData.customFooter : null);
}

const BUILTIN = new Set();
for (const cat of menuData) for (const c of cat.commands) BUILTIN.add(String(c).toLowerCase());
['addcmd','delcmd','listcmd','setfooter','setbio','setdp','setsong','ownerinfo','menu','owner'].forEach(c => BUILTIN.add(c));
const isBuiltin = name => BUILTIN.has(String(name || '').toLowerCase());

function contentOf(msg) {
  const m = (msg && msg.message) || {};
  return m.ephemeralMessage?.message || m.viewOnceMessage?.message ||
         m.viewOnceMessageV2?.message || m.viewOnceMessageV2Extension?.message || m;
}
function quotedOf(msg) {
  const c = contentOf(msg);
  const ext = c.extendedTextMessage || c.imageMessage || c.videoMessage || c.audioMessage || c.documentMessage || {};
  return (ext.contextInfo && ext.contextInfo.quotedMessage) || null;
}
async function downloadNode(node, msg) {
  const { downloadMediaMessage } = require('@whiskeysockets/baileys');
  const fake = { key: { remoteJid: msg.key.remoteJid, id: msg.key.id, participant: msg.key.participant }, message: node };
  return downloadMediaMessage(fake, 'buffer', {});
}
/* Reply ki gayi media ya khud is message ki media (caption command). */
async function mediaBuffer(msg, kind) {
  const c = contentOf(msg);
  const key = kind + 'Message';
  if (c[key]) return { buffer: await downloadNode(c, msg), node: c[key] };
  const q = quotedOf(msg);
  const qc = q ? (q.ephemeralMessage?.message || q.viewOnceMessage?.message || q.viewOnceMessageV2?.message || q) : null;
  if (qc && qc[key]) return { buffer: await downloadNode(qc, msg), node: qc[key] };
  return null;
}

const OWNER_CMDS = [
  '.addcmd <name> | <reply text> — naya command banao',
  '.delcmd <name> — dynamic command remove karo',
  '.listcmd — dynamic commands list',
  '.setfooter <text> — footer change (.setfooter reset = default)',
  '.setname <text> — bot profile name',
  '.setbio <text> — bot bio/status',
  '.setdp — image reply/caption se bot DP',
  '.setsong — audio reply / .setsong <url> / .setsong off (menu audio)',
  '.ownerinfo — owner info + ye list',
];

/* Dynamic command chalao (index.js unknown-command branch se). */
async function runDynamic(name, sock, from, msg, ctx) {
  const botData = ensureStore(ctx.botData || {});
  syncFooter(botData);
  const entry = botData.dynamicCmds[String(name).toLowerCase()];
  if (!entry) return false;
  let text = typeof entry === 'string' ? entry : (entry.reply || '');
  const senderNum = digits(String((ctx && ctx.sender) || '').split('@')[0]);
  text = text.replace(/\{name\}/gi, (msg && msg.pushName) || 'Friend')
             .replace(/\{number\}/gi, senderNum ? '+' + senderNum : '')
             .replace(/\{args\}/gi, (ctx && ctx.q) || '');
  await sock.sendMessage(from, { text: footerLib.withFooter(text) }, { quoted: msg });
  return true;
}

async function handleOwnerControl(name, sock, from, msg, ctx) {
  ctx = ctx || {}; ctx.args = ctx.args || [];
  const q = (ctx.q || ctx.args.join(' ')).trim();
  const botData = ensureStore(ctx.botData || {});
  syncFooter(botData);
  const send = text => sock.sendMessage(from, { text: footerLib.withFooter(text) }, { quoted: msg });
  const save = () => { try { ctx.saveBotData && ctx.saveBotData(); } catch (e) {} };

  if (!isStrictOwner(sock, msg, ctx)) {
    await send('❌ Sirf bot owner ye command use kar sakta hai.');
    return true;
  }

  if (name === 'addcmd') {
    const m = q.match(/^([a-zA-Z0-9_-]{1,30})\s*\|\s*([\s\S]+)$/);
    if (!m) { await send('❌ Usage: .addcmd <name> | <reply text>\nExample: .addcmd salam | Walaikum Assalam {name} 👋'); return true; }
    const cmd = m[1].toLowerCase();
    const reply = m[2].trim();
    if (isBuiltin(cmd)) { await send(`❌ .${cmd} pehle se built-in command hai, override nahi ho sakta.`); return true; }
    const existed = !!botData.dynamicCmds[cmd];
    botData.dynamicCmds[cmd] = { reply, addedAt: Date.now() };
    save();
    await send(`✅ Command .${cmd} ${existed ? 'update' : 'ban gaya'} — abhi se chalega.\nReply: ${reply.slice(0, 200)}`);
    return true;
  }

  if (name === 'delcmd') {
    const cmd = q.toLowerCase().replace(/^\./, '').split(/\s+/)[0];
    if (!cmd) { await send('❌ Usage: .delcmd <name>'); return true; }
    if (!botData.dynamicCmds[cmd]) { await send(`❌ .${cmd} dynamic command nahi mila. .listcmd dekho.`); return true; }
    delete botData.dynamicCmds[cmd];
    save();
    await send(`🗑️ Command .${cmd} remove ho gaya.`);
    return true;
  }

  if (name === 'listcmd') {
    const names = Object.keys(botData.dynamicCmds).sort();
    if (!names.length) { await send('📭 Koi dynamic command nahi hai.\nBanao: .addcmd <name> | <reply text>'); return true; }
    await send(`🧩 *Dynamic Commands (${names.length})*\n\n` +
      names.map((n, i) => `${i + 1}. .${n} — ${String(botData.dynamicCmds[n].reply || botData.dynamicCmds[n]).slice(0, 60)}`).join('\n'));
    return true;
  }

  if (name === 'setfooter') {
    if (!q) { await send(`🏷️ Current footer: ${footerLib.getFooterLine()}\nChange: .setfooter <text>\nDefault: .setfooter reset`); return true; }
    if (/^(reset|default|off)$/i.test(q)) {
      botData.customFooter = null;
      footerLib.setCustomFooter(null);
      save();
      await send('✅ Footer default ho gaya.');
      return true;
    }
    botData.customFooter = q.slice(0, 80);
    footerLib.setCustomFooter(botData.customFooter);
    save();
    await send(`✅ Footer set ho gaya: ${footerLib.getFooterLine()}`);
    return true;
  }

  if (name === 'setname') {
    if (!q) { await send('❌ Usage: .setname <bot name>'); return true; }
    try { await sock.updateProfileName(q.slice(0, 25)); }
    catch (e) { await send('❌ Profile name change nahi hua: ' + e.message); return true; }
    botData.userNames = botData.userNames || {};
    if (ctx.session && ctx.session.userId) botData.userNames[ctx.session.userId] = q;
    save();
    await send(`✅ Bot name set ho gaya: *${q}*`);
    return true;
  }

  if (name === 'setbio') {
    if (!q) { await send('❌ Usage: .setbio <bio text>'); return true; }
    try { await sock.updateProfileStatus(q.slice(0, 139)); }
    catch (e) { await send('❌ Bio change nahi hua: ' + e.message); return true; }
    await send('✅ Bot bio update ho gayi.');
    return true;
  }

  if (name === 'setdp') {
    let media = null;
    try { media = await mediaBuffer(msg, 'image'); } catch (e) {}
    if (!media || !media.buffer || !media.buffer.length) {
      await send('❌ Image ko reply karke .setdp likho, ya image caption mein .setdp bhejo.');
      return true;
    }
    const ownJid = sock.user && sock.user.id;
    try { await sock.updateProfilePicture(ownJid, media.buffer); }
    catch (e) { await send('❌ DP change nahi hui: ' + e.message); return true; }
    await send('✅ Bot DP update ho gayi 🖼️');
    return true;
  }

  if (name === 'setsong') {
    if (/^(off|remove|delete|reset)$/i.test(q)) {
      botData.menuSong = null; save();
      await send('🔇 Menu song off ho gaya. Ab .menu sirf pic + text aayega.');
      return true;
    }
    if (/^https?:\/\/\S+$/i.test(q)) {
      botData.menuSong = { type: 'url', url: q, mimetype: 'audio/mpeg' };
      save();
      await send('🎵 Menu song set ho gaya (URL). .menu par pic ke baad audio aayega.');
      return true;
    }
    let media = null;
    try { media = await mediaBuffer(msg, 'audio'); } catch (e) {}
    if (media && media.buffer && media.buffer.length) {
      if (media.buffer.length > 8 * 1024 * 1024) {
        await send('❌ Audio 8MB se bara hai, chhota audio bhejo ya .setsong <url> use karo.');
        return true;
      }
      botData.menuSong = {
        type: 'buffer',
        data: media.buffer.toString('base64'),
        mimetype: (media.node && media.node.mimetype) || 'audio/ogg; codecs=opus',
      };
      save();
      await send('🎵 Menu song save ho gaya. .menu par pic ke baad voice note aayega.');
      return true;
    }
    await send('❌ Audio ko reply karke .setsong likho, ya .setsong <audio url>, ya .setsong off.');
    return true;
  }

  if (name === 'ownerinfo') {
    const dyn = Object.keys(botData.dynamicCmds).length;
    await send(
      `👑 *Owner:* ALI KING\n` +
      `📱 *Number:* +${ownerDigits()}\n` +
      `📢 *Channel:* ${CHANNEL_LINK}\n` +
      `🧩 Dynamic commands: ${dyn} (.listcmd)\n` +
      `🏷️ Footer: ${footerLib.getFooterLine()}\n` +
      `🎵 Menu song: ${botData.menuSong ? 'ON' : 'OFF'}\n\n` +
      `👑 *Owner Commands*\n` + OWNER_CMDS.map(c => '• ' + c).join('\n')
    );
    return true;
  }

  return false;
}

/* .menu ke baad menu song (voice note) bhejo agar set hai. */
async function sendMenuSong(sock, from, msg, botData) {
  try {
    const song = botData && botData.menuSong;
    if (!song) return false;
    let audio = null;
    if (song.type === 'url' && song.url) audio = { url: song.url };
    else if (song.type === 'buffer' && song.data) audio = Buffer.from(song.data, 'base64');
    if (!audio) return false;
    await sock.sendMessage(from, {
      audio, mimetype: song.mimetype || 'audio/mpeg', ptt: true, __noFooter: true,
    }, { quoted: msg });
    return true;
  } catch (e) {
    console.error('[MENU] menu song send failed:', e.message);
    return false;
  }
}

module.exports = {
  handleOwnerControl, runDynamic, sendMenuSong,
  isStrictOwner, isBuiltin, ensureStore, syncFooter, ownerDigits, OWNER_CMDS,
};
