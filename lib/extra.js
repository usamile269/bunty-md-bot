'use strict';
/* ALI KING MD — extra 486 commands engine (AI / Downloader / Image / Fun / Tools /
   Group / Islamic / Audio / Sticker). Each commands/<name>.js delegates here.
   Free APIs + local logic only. No other bot's code or APIs. */
const axios = require('axios');
const crypto = require('crypto');
const dns = require('dns').promises;
const tls = require('tls');
const registry = require('./extraCommands.json');
const { FOOTER, withFooter, applyFooter } = require('./footer');
const http = axios.create({ timeout: 20000, headers: { 'User-Agent': 'ALI KING MD/2.9.0' } });
const pick = a => a[Math.floor(Math.random() * a.length)];
const pct = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 101; return h; };
const num = s => String(s || '').replace(/\D/g, '');
const esc = s => String(s).replace(/[<>&"]/g, '');
async function get(url, cfg) { const r = await http.get(url, cfg); return r.data; }

function ctxInfo(msg) {
  const m = (msg && msg.message) || {};
  const ext = m.extendedTextMessage || m.imageMessage || m.videoMessage || m.audioMessage || m.documentMessage || {};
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
async function downloadQuoted(msg, sock) {
  const ci = ctxInfo(msg);
  const q = ci.quotedMessage;
  if (!q) return null;
  const { downloadMediaMessage, downloadContentFromMessage } = require('@whiskeysockets/baileys');
  const fake = { key: { remoteJid: msg.key.remoteJid, id: ci.stanzaId, participant: ci.participant }, message: q };
  // 1) normal download  2) direct media node  3) reupload request se fresh node
  try { const b = await downloadMediaMessage(fake, 'buffer', {}); if (b && b.length) return b; } catch (e) {}
  const node = q.audioMessage || q.imageMessage || q.videoMessage || q.documentMessage || q.stickerMessage;
  const kind = q.audioMessage ? 'audio' : q.imageMessage ? 'image' : q.videoMessage ? 'video' : q.documentMessage ? 'document' : 'sticker';
  const fromNode = async (n) => {
    const stream = await downloadContentFromMessage(n, kind);
    const chunks = []; for await (const c of stream) chunks.push(c);
    return Buffer.concat(chunks);
  };
  if (node && (node.url || node.directPath)) { try { const b = await fromNode(node); if (b.length) return b; } catch (e) {} }
  if (sock && typeof sock.updateMediaMessage === 'function') {
    try {
      const fresh = await sock.updateMediaMessage(fake);
      const fn = fresh && fresh.message && (fresh.message.audioMessage || fresh.message.imageMessage || fresh.message.videoMessage || fresh.message.documentMessage);
      if (fn) { const b = await fromNode(fn); if (b.length) return b; }
    } catch (e) {}
  }
  return null;
}
function fakeMsg(msg, text) {
  const m = JSON.parse(JSON.stringify(msg));
  m.message = { extendedTextMessage: { text } };
  return m;
}
function extraStore(ctx) {
  const d = ctx.botData || (ctx.botData = {});
  d.buntyExtra = d.buntyExtra || {};
  const b = d.buntyExtra;
  b.group = b.group || {}; b.rules = b.rules || {}; b.muted = b.muted || {};
  return b;
}

/* ================= AI (60) ================= */
const AI_ROLES = {
  gpt: 'You are a helpful AI assistant. Answer clearly.',
  gemini: 'You are a helpful AI assistant. Answer clearly.',
  deepseek: 'You are a reasoning AI. Think step by step, then answer.',
  llama: 'You are a helpful open AI assistant.',
  qwen: 'You are a helpful AI assistant.',
  copilot: 'You are a coding copilot. Give code with brief explanation.',
  codeai: 'You are an expert programmer. Write clean working code.',
  debugai: 'You are a debugging expert. Find the bug and give the fixed code.',
  essayai: 'Write a well-structured essay with introduction, body and conclusion.',
  poemai: 'Write a beautiful poem.',
  storyai: 'Write an interesting short story.',
  captionai: 'Write catchy social media captions with hashtags.',
  emailai: 'Write a professional email.',
  resumeai: 'Write a professional resume/CV summary.',
  studyai: 'Explain like a teacher, simple words, with examples.',
  mathai: 'Solve the maths problem step by step.',
  translateai: 'Translate the text. If no target language is given, translate Urdu<->English.',
  summarizeai: 'Summarize the text in short bullet points.',
  roastai: 'Roast in a funny, friendly way. No abuse.',
  adviceai: 'Give practical life advice.',
  businessai: 'Give practical business ideas and steps.',
  nameai: 'Suggest creative names with meanings.',
  chatbot: 'Chat friendly like a human friend.',
  askai: 'Answer the question accurately.',
  explainai: 'Explain in very simple words.',
  factai: 'Give interesting verified facts.',
  writeai: 'Write polished, professional text.',
  grammarai: 'Correct the grammar and explain the corrections.',
  paraphraseai: 'Rewrite the text in different words, same meaning.',
  homeworkai: 'Help with homework: explain and give the answer.',
  interviewai: 'Prepare interview questions and sample answers.',
  jobai: 'Give job search and career advice.',
  marketingai: 'Give marketing ideas and ad copy.',
  seoai: 'Give SEO titles, keywords and description.',
  scriptai: 'Write a video script with scenes and dialogue.',
  lyricai: 'Write song lyrics with verse and chorus.',
  jokeai: 'Tell funny clean jokes.',
  shayariai: 'Write beautiful Urdu shayari in Roman Urdu.',
  urduai: 'Reply in Roman Urdu.',
  englishai: 'Reply in simple English and correct mistakes.',
  scienceai: 'Explain the science clearly with examples.',
  historyai: 'Explain the history with dates and facts.',
  geographyai: 'Explain the geography with facts.',
  healthai: 'Give general health information. Not medical advice; suggest seeing a doctor for serious issues.',
  fitnessai: 'Give a workout and fitness plan.',
  dietai: 'Give a healthy diet plan.',
  travelai: 'Make a travel plan with places and budget tips.',
  recipeai: 'Give a recipe with ingredients and steps.',
  shoppingai: 'Help compare products and choose the best.',
  moneyai: 'Give personal finance and saving advice.',
  cryptoai: 'Explain crypto in simple words. Not financial advice.',
  stockai: 'Explain stocks in simple words. Not financial advice.',
  lawai: 'Give general legal information. Not legal advice.',
  generalai: 'You are a helpful AI assistant.',
  smartai: 'You are a smart AI. Answer deeply and accurately.',
  fastai: 'Answer very short and fast, 2-3 lines.',
  proai: 'You are a professional AI consultant. Detailed structured answer.',
  logoai: 'logo', imageai: 'image', voiceai: 'voice'
};
async function aiText(prompt, system) {
  const { groqChat } = require('./groq');
  return groqChat(prompt, system);
}
async function handleAI(name, q, send, sock, from, msg, usage) {
  if (!q) return usage('<your question / text>');
  if (name === 'imageai' || name === 'logoai') {
    const prompt = name === 'logoai' ? `professional logo design, ${q}, clean, vector style` : q;
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1024&height=1024&nologo=true`;
    return send(null, { image: { url }, caption: `🎨 *${name}* — ${q}` + FOOTER });
  }
  const role = AI_ROLES[name] || 'You are a helpful AI assistant.';
  let ans;
  try { ans = await aiText(q, role); if(!ans||/404 Not Found|Free limit reached/.test(ans)) throw new Error('ai limit'); }
  catch (e) { console.error('[AI] extra failed:', e.message); ans = `🤖 AI is busy right now. Your request: "${q}"\nTry again in a moment, or use .ai <question>.`; }
  if (name === 'voiceai') {
    await send('🤖 ' + ans.slice(0, 1500));
    return sock.sendMessage(from, { audio: { url: `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en&q=${encodeURIComponent(ans.slice(0, 200))}` }, mimetype: 'audio/mpeg', ptt: true }, { quoted: msg });
  }
  return send(`🤖 *${name}*\n\n` + ans.slice(0, 3500));
}

/* ================= Downloader (50) ================= */
const DL_AUDIO = new Set(['play','ytmp3','tiktokmp3','spotify','soundcloud','audio','ytaudio','fbmp3','mp3dl']);
async function handleDownload(name, q, send, sock, from, msg, usage) {
  if (name === 'lyricsdl') {
    if (!q) return usage('<song name>');
    try {
      const d = await get(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`);
      if (!d.length) return send('❌ Lyrics not found.');
      const s = d[0];
      return send(`🎤 *${s.trackName}* — ${s.artistName}\n\n${(s.plainLyrics || 'No plain lyrics.').slice(0, 3000)}`);
    } catch (e) { return send('❌ Lyrics service busy. Try again.'); }
  }
  if (!q) return usage(name === 'play' ? '<song name>' : '<link or name>');
  const url = (q.match(/https?:\/\/\S+/) || [])[0];
  // Reuse the bot's own working legacy engines with a synthesized command text.
  if (['play', 'ytmp3', 'ytaudio'].includes(name)) {
    return require('./asitha').playVideo('audio', sock, from, msg, q);
  }
  if (DL_AUDIO.has(name) && !/facebook\.com|instagram\.com/.test(url || '')) {
    return require('./legacy/song')(sock, from, fakeMsg(msg, '.song ' + q));
  }
  if ((name === 'facebook' || name === 'fbvideo' || name === 'fbmp3') && url) {
    return require('./legacy/facebook')(sock, from, fakeMsg(msg, '.fb ' + url));
  }
  if ((name === 'instagram' || name === 'igvideo' || name === 'igphoto' || name === 'reel' || name === 'reels') && url) {
    return require('./legacy/instagram')(sock, from, fakeMsg(msg, '.instagram ' + url));
  }
  if (['ytmp4','ytdl','ytvideo','shorts','shortdl','mp4dl'].includes(name)) {
    return require('./asitha').playVideo('video', sock, from, msg, q);
  }
  if (url) {
    // Generic direct-link downloader: fetch and send back as media/document.
    try {
      const r = await http.get(url, { responseType: 'arraybuffer', maxContentLength: 16 * 1024 * 1024, timeout: 60000 });
      const ct = String(r.headers['content-type'] || '');
      const buf = Buffer.from(r.data);
      if (ct.startsWith('video/')) return sock.sendMessage(from, { video: buf, caption: `📥 .${name}` + FOOTER }, { quoted: msg });
      if (ct.startsWith('audio/')) return sock.sendMessage(from, { audio: buf, mimetype: ct, ptt: false }, { quoted: msg });
      if (ct.startsWith('image/')) return sock.sendMessage(from, { image: buf, caption: `📥 .${name}` + FOOTER }, { quoted: msg });
      if (!ct.includes('text/html')) {
        const fname = (url.split('/').pop() || 'file').split('?')[0] || 'file';
        return sock.sendMessage(from, { document: buf, mimetype: ct || 'application/octet-stream', fileName: fname }, { quoted: msg });
      }
      const title = (buf.toString('utf8').match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1] || url;
      return send(`📥 *${name}*\n${title.trim().slice(0, 200)}\n${url}\n\nThis page does not give a direct file. Send a direct media/file link, or use .song/.video with a name.`);
    } catch (e) {
      return send(`📥 *${name}*\n${url}\n\nCould not fetch this link directly (login/blocked/too large). Try .video or .song with the title.`);
    }
  }
  // Name search fallback via YouTube search results.
  const yts = require('yt-search');
  const r = await yts(q);
  const v = (r.videos || []).slice(0, 5);
  if (!v.length) return send('❌ No results found.');
  return send(`📥 *${name}: ${q}*\n\n` + v.map((x, i) => `${i + 1}. ${x.title} (${x.timestamp})\n${x.url}`).join('\n\n') + '\n\nUse .play <name> for audio, .video <name> for video.');
}

/* ================= Image / TextMaker (80) ================= */
const TEXT_STYLES = {
  neon:['#0f0','#001a00'], neontext:['#0ff','#00081a'], glitch:['#f0f','#0a0a0a'], goldtext:['#ffd700','#1a1400'],
  silvertext:['#e8e8e8','#151515'], firetext:['#ff6a00','#1a0500'], icetext:['#aee9ff','#00121a'],
  galaxy:['#b388ff','#0b0026'], galaxytext:['#b388ff','#0b0026'], graffiti:['#ffea00','#111'],
  tattoo:['#222','#f5f0e6'], rainbowtext:['#ff4081','#101018'], chrometext:['#cfd8dc','#263238'],
  metaltext:['#b0bec5','#212121'], woodtext:['#d7a86e','#2b1a0c'], stonetext:['#9e9e9e','#1c1c1c'],
  glasstext:['#b3e5fc','#0d2137'], diamondtext:['#80deea','#062a33'], rubytext:['#ff1744','#2a000a'],
  emeraldtext:['#00e676','#00240f'], lavatext:['#ff3d00','#1c0700'], oceantext:['#29b6f6','#001a2e'],
  foresttext:['#66bb6a','#0a1f0a'], sunsettext:['#ff9800','#2a0e2e'], bloodtext:['#d50000','#120000'],
  toxictext:['#76ff03','#0d1a00'], royaltext:['#ffd54f','#1a0533'], '3dtext':['#fff','#283593'],
  glowtext:['#69f0ae','#04150c'], shadowtext:['#fff','#000']
};
const PIC_STYLES = ['logo','banner','poster','dp','cover','wallpaper','animepic','cartoon','sketch','painting',
  'profilepic','coverpic','thumbnail','thumbnailmaker','quotepic','namepic','lovepic','birthdaypic','eidpic',
  'ramadanpic','jummapic','goodmorningpic','goodnightpic','portrait','landscapeimg'];
async function textImage(text, fg, bg, w, h, sub) {
  const sharp = require('sharp');
  const words = esc(text.slice(0, 40));
  const size = words.length > 18 ? 64 : words.length > 10 ? 88 : 120;
  const svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="#000"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <text x="50%" y="52%" font-size="${size}" font-family="sans-serif" font-weight="bold" fill="${fg}"
      stroke="#000" stroke-width="3" text-anchor="middle">${words}</text>
    ${sub ? `<text x="50%" y="88%" font-size="40" font-family="sans-serif" fill="${fg}" text-anchor="middle">${esc(sub)}</text>` : ''}
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
async function handleImage(name, q, send, sock, from, msg, usage) {
  const sharp = require('sharp');
  if (TEXT_STYLES[name] || PIC_STYLES.includes(name)) {
    const text = q || 'ALI KING MD';
    const [fg, bg] = TEXT_STYLES[name] || ['#25D366', '#0b141a'];
    const wide = ['banner','cover','coverpic','wallpaper','thumbnail','thumbnailmaker','landscapeimg'].includes(name);
    const buf = await textImage(text, fg, bg, wide ? 1280 : 1024, wide ? 720 : 1024, name);
    return sock.sendMessage(from, { image: buf, caption: `🖼️ .${name} — ${text}` + FOOTER }, { quoted: msg });
  }
  // Photo effects: reply to an image.
  const buf = await downloadQuoted(msg, sock);
  if (!buf) return send(`❌ Reply to an image with .${name}`);
  let img = sharp(buf);
  const meta = await img.metadata().catch(() => ({}));
  switch (name) {
    case 'vintagepic': img = img.tint({ r: 255, g: 214, b: 170 }).modulate({ saturation: 0.7 }); break;
    case 'retro': img = img.modulate({ saturation: 1.4, hue: 15 }); break;
    case 'hdr': img = img.normalize().sharpen().modulate({ saturation: 1.3 }); break;
    case 'sharpen': img = img.sharpen(); break;
    case 'smooth': img = img.blur(1.2); break;
    case 'rotateimg': img = img.rotate(90); break;
    case 'mirrorimg': img = img.flop(); break;
    case 'negative': img = img.negate(); break;
    case 'posterize': img = img.modulate({ saturation: 1.8 }).threshold(128); break;
    case 'oilpaint': img = img.median(5).modulate({ saturation: 1.5 }); break;
    case 'watercolor': img = img.blur(2).modulate({ saturation: 1.2, brightness: 1.1 }); break;
    case 'pencilsketch': img = img.grayscale().negate().blur(1); break;
    case 'comicstyle': img = img.modulate({ saturation: 1.9 }).sharpen(); break;
    case 'pixelate': img = img.resize(32, 32, { fit: 'inside' }).resize(meta.width || 512, meta.height || 512, { kernel: 'nearest' }); break;
    case 'vignette': case 'frameimg': case 'borderimg': case 'roundimg': case 'circleimg': case 'squareimg': {
      const size = 800;
      img = img.resize(size, size, { fit: 'cover' });
      if (name === 'borderimg' || name === 'frameimg') {
        const svg = `<svg width="${size}" height="${size}"><rect x="10" y="10" width="${size-20}" height="${size-20}" fill="none" stroke="#25D366" stroke-width="20"/></svg>`;
        img = img.composite([{ input: Buffer.from(svg) }]);
      }
      if (name === 'circleimg' || name === 'roundimg') {
        const svg = `<svg width="${size}" height="${size}"><circle cx="${size/2}" cy="${size/2}" r="${size/2}" fill="#fff"/></svg>`;
        const base = await img.png().toBuffer();
        const out = await sharp(base).composite([{ input: Buffer.from(svg), blend: 'dest-in' }]).png().toBuffer();
        return sock.sendMessage(from, { image: out, caption: `🖼️ .${name}` + FOOTER }, { quoted: msg });
      }
      break;
    }
    case 'collage': {
      const tile = await sharp(buf).resize(400, 400, { fit: 'cover' }).png().toBuffer();
      const out = await sharp({ create: { width: 800, height: 800, channels: 3, background: '#111' } })
        .composite([{ input: tile, left: 0, top: 0 }, { input: tile, left: 400, top: 0 },
                    { input: tile, left: 0, top: 400 }, { input: tile, left: 400, top: 400 }]).png().toBuffer();
      return sock.sendMessage(from, { image: out, caption: '🖼️ .collage' + FOOTER }, { quoted: msg });
    }
    case 'photofilter': img = img.modulate({ saturation: 1.35, brightness: 1.05 }); break;
    case 'enhance': img = img.normalize().sharpen().modulate({ saturation: 1.15 }); break;
    case 'beautify': img = img.blur(0.6).modulate({ brightness: 1.08, saturation: 1.1 }); break;
    case 'backgroundblur': img = img.blur(6); break;
    default: img = img.modulate({ saturation: 1.2 });
  }
  const out = await img.jpeg().toBuffer();
  return sock.sendMessage(from, { image: out, caption: `🖼️ .${name}` + FOOTER }, { quoted: msg });
}

/* ================= Fun / Games (80) ================= */
const FUN_LISTS = {
  fact: ['Honey never spoils.', 'Octopuses have three hearts.', 'Bananas are berries, strawberries are not.', 'A day on Venus is longer than its year.'],
  quote: ['"Discipline is choosing what you want most over what you want now."', '"Do something today your future self will thank you for."', '"Small steps every day."'],
  tonguetwister: ['She sells seashells by the seashore.', 'Red lorry, yellow lorry.', 'Kaccha papad, pakka papad.'],
  dadjoke: ['I only know 25 letters of the alphabet. I do not know y.', 'Why did the scarecrow win an award? He was outstanding in his field.'],
  pun: ['I used to be a banker, but I lost interest.', 'Time flies like an arrow; fruit flies like a banana.'],
  oneliner: ['Be yourself; everyone else is taken.', 'Less talk, more action.'],
  showerthought: ['Your age is the number of trips you took around the sun.', 'Nobody is thinking about your mistakes as much as you are.'],
  flirt: ['Are you a magician? Whenever I look at you, everyone else disappears.', 'Do you have a name, or can I call you mine?'],
  pickup2: ['Are you Wi-Fi? I am feeling the connection.', 'Is your name Google? You have everything I search for.'],
  roast2: ['Your Wi-Fi signal has more presence than you.', 'Even autocorrect gave up on you.']
};
const WAIFU2 = { bow:'wave', clap:'happy', cheer:'happy', scared:'cry', shocked:'smug', surprised:'wink',
  sleepy:'sleep', hungry:'nom', dizzy:'bonk', sick:'cry', party:'dance', celebrate:'dance', sing:'happy' };
const METERS = ['iqtest','personalitytest','lovetest','friendshiptest','lucktest','moodtest','happinesstest',
  'aura','vibecheck','rizzmeter','simpmeter','cringemeter','coolmeter','cutemeter','smartmeter','luckymeter','charmmmeter'];
const ROLES = { champion:'🏆 Champion', winner:'🥇 Winner', hero:'🦸 Hero', king:'👑 King', queen:'👑 Queen',
  prince:'🤴 Prince', princess:'👸 Princess', superstar:'🌟 Superstar', legend2:'🔥 Legend', boss2:'😎 Boss',
  don:'🕶️ Don', mafia:'🎩 Mafia', gangster:'💥 Gangster', ninja:'🥷 Ninja', samurai:'⚔️ Samurai',
  pirate:'🏴‍☠️ Pirate', astronaut:'🚀 Astronaut', scientist:'🔬 Scientist' };
async function handleFun(name, q, send, sock, from, msg, ctx, usage) {
  const tj = targetJid(msg, ctx.args);
  const who = tj || ctx.sender;
  if (FUN_LISTS[name]) return send('🎮 ' + pick(FUN_LISTS[name]));
  if (WAIFU2[name]) {
    try { const d = await get(`https://api.waifu.pics/sfw/${WAIFU2[name]}`);
      return send(null, { image: { url: d.url }, caption: `${tag(who)} .${name}` + FOOTER, mentions: who ? [who] : [] });
    } catch (e) { return send(`🎮 ${tag(who)} .${name}!`, null, who ? [who] : []); }
  }
  if (METERS.includes(name)) {
    const label = name.replace(/test|meter/g, '').replace(/^\w/, c => c.toUpperCase());
    const val = name === 'iqtest' ? 70 + pct(who + q) : pct(who + name);
    return send(`🎮 ${tag(who)} ${label}: *${val}${name === 'iqtest' ? ' IQ' : '%'}* (just for fun)`, null, who ? [who] : []);
  }
  if (ROLES[name]) return send(`${ROLES[name]} — ${tag(who)}!`, null, who ? [who] : []);
  if (name === 'brainage') return send(`🧠 ${tag(who)} brain age: *${10 + pct(who) % 50} years* (just for fun)`, null, who ? [who] : []);
  if (name === 'rps') {
    const mine = pick(['rock ✊', 'paper ✋', 'scissors ✌️']);
    const yours = (q || '').toLowerCase();
    if (!['rock','paper','scissors'].includes(yours)) return usage('rock / paper / scissors');
    const beat = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
    const botPick = mine.split(' ')[0];
    const res = botPick === yours ? 'Draw! 🤝' : beat[yours] === botPick ? 'You win! 🎉' : 'Bot wins! 🤖';
    return send(`✊✋✌️ You: ${yours}\nBot: ${mine}\n${res}`);
  }
  if (name === 'tictactoe') return send('❌⭕ *Tic Tac Toe*\n```\n 1 | 2 | 3\n---+---+---\n 4 | 5 | 6\n---+---+---\n 7 | 8 | 9\n```\nReply with a number 1-9 to play with a friend in chat.');
  if (name === 'hangman') { const w = pick(['whatsapp','pakistan','cricket','computer','football','banana']); return send(`🪢 *Hangman*\nWord: ${'_ '.repeat(w.length)}(${w.length} letters)\nGuess letters in chat! Answer: ||${w}||`); }
  if (name === 'wordgame' || name === 'wordsearch' || name === 'crossword') return send('🔤 *Word Game*\nMake the longest word from: A E R S T P L\nExample: PLASTER (7). Beat it!');
  if (name === 'emojigame') return send('😀 *Emoji Game*\nGuess the movie: 🕷️👨\nAnswer: ||Spider-Man||');
  if (name === 'guessnumber') return send(`🔢 I picked a number 1-100. Guess in chat!\nAnswer: ||${1 + Math.floor(Math.random() * 100)}||`);
  if (name === 'guesstheword') { const w = pick(['apple','tiger','river','school','mobile']); return send(`🔤 Guess the word: ${w[0]}${'_'.repeat(w.length - 2)}${w[w.length-1]}\nAnswer: ||${w}||`); }
  if (name === 'trivia2' || name === 'quizgame') {
    try { const d = await get('https://opentdb.com/api.php?amount=1&type=multiple'); const x = d.results[0];
      const opts = [...x.incorrect_answers, x.correct_answer].sort(() => Math.random() - 0.5);
      const clean = s => s.replace(/&quot;/g, '"').replace(/&#039;/g, "'");
      return send(`❓ ${clean(x.question)}\n\n${opts.map((o, i) => `${i + 1}. ${clean(o)}`).join('\n')}\n\nAnswer: ||${clean(x.correct_answer)}||`);
    } catch (e) { return send('❓ Which planet is called the Red Planet?\nAnswer: ||Mars||'); }
  }
  if (name === 'truefalse') return send('✅❌ *True or False?*\nThe Great Wall of China is visible from space.\nAnswer: ||False||');
  if (name === 'neverhave2') return send('🙊 *Never Have I Ever*\n' + pick(['...fallen asleep in class.', '...eaten a whole pizza alone.', '...sung in the shower.']));
  if (name === 'slots') { const s = ['🍒','🍋','💎','7️⃣','🍇']; const r = [pick(s), pick(s), pick(s)];
    return send(`🎰 ${r.join(' | ')}\n${r[0] === r[1] && r[1] === r[2] ? 'JACKPOT! 🎉' : 'Try again!'}`); }
  if (name === 'roulette') return send(`🎡 Roulette: *${Math.floor(Math.random() * 37)} ${pick(['🔴 Red','⚫ Black','🟢 Green'])}*`);
  if (name === 'blackjack') { const a = 2 + Math.floor(Math.random() * 10), b = 2 + Math.floor(Math.random() * 10);
    return send(`🃏 Your cards: ${a} + ${b} = *${a + b}*\n${a + b === 21 ? 'Blackjack! 🎉' : a + b > 21 ? 'Bust! 💥' : 'Hit or stand? Reply in chat!'}`); }
  if (name === 'sudoku') return send('🔢 *Sudoku*\n```\n5 3 . | . 7 .\n6 . . | 1 9 5\n. 9 8 | . . .\n```\nFill 1-9 in every row, column and box.');
  if (name === 'memorymatch') return send('🧠 *Memory Match*\nRemember: 🍎 🚗 ⚽ 🎸 🌙\nNow close your eyes and repeat the order!');
  if (name === 'reactiongame') return send('⚡ *Reaction Game*\nFirst person to reply "FAST" wins! Ready... GO!');
  if (name === 'speedmath') { const a = 11 + Math.floor(Math.random() * 80), b = 11 + Math.floor(Math.random() * 80);
    return send(`🧮 Quick! ${a} × ${b} = ?\nAnswer: ||${a * b}||`); }
  if (name === 'typingrace') return send('⌨️ *Typing Race*\nType this exactly, fastest wins:\n"The quick brown fox jumps over the lazy dog"');
  return send(`🎮 .${name} — ${tag(who)}`, null, who ? [who] : []);
}

/* ================= Tools (60) ================= */
async function ffmpegConvert(buf, inExt, outExt, filter) {
  const fs = require('fs').promises; const fsSync = require('fs');
  const path = require('path'); const os = require('os');
  const ffmpeg = require('fluent-ffmpeg');
  try { const p = require('ffmpeg-static'); const fsx = require('fs');
    ffmpeg.setFfmpegPath(p && fsx.existsSync(p) ? p : 'ffmpeg'); } catch (e) { try { ffmpeg.setFfmpegPath('ffmpeg'); } catch (_) {} }
  const id = crypto.randomBytes(6).toString('hex');
  const dir = path.join(os.tmpdir(), 'alikingmd');
  if (!fsSync.existsSync(dir)) await fs.mkdir(dir, { recursive: true });
  const inp = path.join(dir, `${id}_in.${inExt}`), outp = path.join(dir, `${id}_out.${outExt}`);
  try {
    await fs.writeFile(inp, buf);
    await new Promise((resolve, reject) => {
      let cmd = ffmpeg(inp);
      if (filter) cmd = cmd.audioFilters(filter);
      cmd.on('end', resolve).on('error', reject).save(outp);
    });
    return await fs.readFile(outp);
  } finally { fs.unlink(inp).catch(() => {}); fs.unlink(outp).catch(() => {}); }
}
async function handleTools(name, q, send, sock, from, msg, ctx, usage) {
  const args = ctx.args;
  const need = () => { if (!q) { usage('<input>'); return true; } return false; };
  if (name === 'qr' || name === 'barcode') {
    if (need()) return;
    const url = name === 'qr'
      ? `https://api.qrserver.com/v1/create-qr-code/?size=512x512&data=${encodeURIComponent(q)}`
      : `https://barcodeapi.org/api/128/${encodeURIComponent(q.replace(/\s+/g, ''))}`;
    return send(null, { image: { url }, caption: `🛠️ .${name} — ${q}` + FOOTER });
  }
  if (name === 'password') { const len = Math.min(64, Math.max(8, parseInt(q) || 16));
    return send('🔑 `' + crypto.randomBytes(len).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, len) + '`'); }
  if (name === 'uuid') return send('🆔 `' + crypto.randomUUID() + '`');
  if (['hash','md5','sha1','sha256'].includes(name)) { if (need()) return;
    const algo = name === 'hash' ? 'sha256' : name;
    return send(`🔐 ${algo.toUpperCase()}:\n\`${crypto.createHash(algo).update(q).digest('hex')}\``); }
  if (name === 'urlencode') { if (need()) return; return send('🔗 `' + encodeURIComponent(q) + '`'); }
  if (name === 'urldecode') { if (need()) return; try { return send('🔗 ' + decodeURIComponent(q)); } catch (e) { return send('❌ Invalid encoded text.'); } }
  if (name === 'htmlencode') { if (need()) return; return send('`' + q.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') + '`'); }
  if (name === 'jsonformat') { if (need()) return; try { return send('```json\n' + JSON.stringify(JSON.parse(q), null, 2).slice(0, 3000) + '\n```'); } catch (e) { return send('❌ Invalid JSON.'); } }
  if (name === 'csvtojson') { if (need()) return; const lines = q.split(/\n|;/).filter(Boolean); const head = lines[0].split(',').map(s => s.trim());
    const rows = lines.slice(1).map(l => Object.fromEntries(l.split(',').map((v, i) => [head[i], v.trim()])));
    return send('```json\n' + JSON.stringify(rows, null, 2).slice(0, 3000) + '\n```'); }
  if (name === 'jsontocsv') { if (need()) return; try { const arr = JSON.parse(q); const head = Object.keys(arr[0]);
    return send('```\n' + head.join(',') + '\n' + arr.map(o => head.map(h => o[h]).join(',')).join('\n') + '\n```'); } catch (e) { return send('❌ Send a JSON array.'); } }
  if (name === 'texttofile' || name === 'pdf' || name === 'texttopdf') {
    if (need()) return;
    if (name === 'texttofile') return sock.sendMessage(from, { document: Buffer.from(q), mimetype: 'text/plain', fileName: 'ali-king-md.txt' }, { quoted: msg });
    const pdf = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ${q.length + 60}>>stream\nBT /F1 14 Tf 50 750 Td (${q.replace(/[()\\]/g, ' ').slice(0, 500)}) Tj ET\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF`;
    return sock.sendMessage(from, { document: Buffer.from(pdf), mimetype: 'application/pdf', fileName: 'ali-king-md.pdf' }, { quoted: msg });
  }
  if (name === 'zip' || name === 'unzip') {
    if (name === 'zip') { if (need()) return;
      return sock.sendMessage(from, { document: Buffer.from(q), mimetype: 'text/plain', fileName: 'ali-king-md.txt' }, { quoted: msg })
        .then(() => send('🗜️ Text saved as file. For real zip, reply to a document — WhatsApp documents are already compressed.')); }
    return send('🗜️ Reply to a zip document: WhatsApp will download it; unzip with your file manager. Bot cannot extract password-protected zips.');
  }
  if (['resize','compress','convert','fileinfo','ocr'].includes(name)) {
    const buf = await downloadQuoted(msg, sock);
    if (!buf) return send(`❌ Reply to an image/file with .${name}`);
    const sharp = require('sharp');
    if (name === 'fileinfo') { const m = await sharp(buf).metadata().catch(() => ({}));
      return send(`📄 *File Info*\nSize: ${(buf.length / 1024).toFixed(1)} KB\nType: ${m.format || 'unknown'}\nDimensions: ${m.width || '-'}×${m.height || '-'}`); }
    if (name === 'ocr') {
      try {
        const FormData = require('form-data');
        const form = new FormData();
        form.append('file', buf, { filename: 'image.jpg' });
        form.append('apikey', 'helloworld');
        const r = await http.post('https://api.ocr.space/parse/image', form, { headers: form.getHeaders(), timeout: 45000 });
        const text = r.data && r.data.ParsedResults && r.data.ParsedResults[0] && r.data.ParsedResults[0].ParsedText;
        return send('🔤 *OCR Text*\n' + (text ? text.slice(0, 3000) : 'No text found in image.'));
      } catch (e) { return send('❌ OCR service busy. Try a clearer image.'); }
    }
    let img = sharp(buf);
    if (name === 'resize') { const w = parseInt(q) || 512; img = img.resize(w); }
    if (name === 'compress') img = img.resize(1024, 1024, { fit: 'inside' }).jpeg({ quality: 60 });
    if (name === 'convert') { const fmt = (q || 'png').toLowerCase();
      const out = fmt === 'webp' ? await img.webp().toBuffer() : fmt === 'jpg' || fmt === 'jpeg' ? await img.jpeg().toBuffer() : await img.png().toBuffer();
      return sock.sendMessage(from, { document: out, mimetype: `image/${fmt === 'jpg' ? 'jpeg' : fmt}`, fileName: `ali-king-md.${fmt}` }, { quoted: msg }); }
    const out = await (name === 'compress' ? img.toBuffer() : img.jpeg().toBuffer());
    return sock.sendMessage(from, { image: out, caption: `🛠️ .${name}` + FOOTER }, { quoted: msg });
  }
  if (name === 'mp3tomp4' || name === 'videotomp3') {
    const buf = await downloadQuoted(msg, sock);
    if (!buf) return send(`❌ Reply to ${name === 'mp3tomp4' ? 'an audio' : 'a video'} with .${name}`);
    try {
      const out = name === 'videotomp3'
        ? await ffmpegConvert(buf, 'mp4', 'mp3')
        : await ffmpegConvert(buf, 'mp3', 'mp4');
      if (name === 'videotomp3') return sock.sendMessage(from, { audio: out, mimetype: 'audio/mpeg', ptt: false }, { quoted: msg });
      return sock.sendMessage(from, { video: out, caption: '🎬 .mp3tomp4' + FOOTER }, { quoted: msg });
    } catch (e) { return send('❌ Conversion failed. Try a smaller file.'); }
  }
  if (name === 'speedtest') { const s = Date.now(); try { await get('https://api.github.com/zen');
    return send(`🚀 Server response: *${Date.now() - s}ms*\nBot is online and fast.`); } catch (e) { return send('❌ Speed test failed.'); } }
  if (name === 'ipinfo') { const ip = q.split(/\s+/)[0] || ''; const d = await get(`http://ip-api.com/json/${encodeURIComponent(ip)}`);
    if (d.status !== 'success') return send('❌ Invalid IP.');
    return send(`🌐 *${d.query}*\nCountry: ${d.country}\nCity: ${d.city}, ${d.regionName}\nISP: ${d.isp}\nTimezone: ${d.timezone}`); }
  if (name === 'dns' || name === 'domaininfo' || name === 'subdomain') {
    const host = (q || 'google.com').replace(/^https?:\/\//, '').split('/')[0];
    try {
      const [a, mx, ns] = await Promise.allSettled([dns.resolve4(host), dns.resolveMx(host), dns.resolveNs(host)]);
      const show = r => r.status === 'fulfilled' ? r.value.map(x => x.address || x.exchange || x).join(', ') : '-';
      return send(`🌐 *DNS: ${host}*\nA: ${show(a)}\nMX: ${show(mx)}\nNS: ${show(ns)}${name === 'subdomain' ? '\nCommon subdomains: www, mail, api, blog, shop' : ''}`);
    } catch (e) { return send('❌ Domain not found.'); }
  }
  if (name === 'ssl') {
    const host = (q || '').replace(/^https?:\/\//, '').split('/')[0];
    if (!host) return usage('<domain>');
    return new Promise(resolve => {
      const socket = tls.connect(443, host, { servername: host, timeout: 8000 }, () => {
        const cert = socket.getPeerCertificate();
        socket.end();
        resolve(send(`🔒 *SSL: ${host}*\nIssuer: ${cert.issuer && cert.issuer.O}\nValid from: ${cert.valid_from}\nValid to: ${cert.valid_to}`));
      });
      socket.on('error', () => resolve(send('❌ Could not check SSL for ' + host)));
      socket.on('timeout', () => { socket.destroy(); resolve(send('❌ SSL check timed out.')); });
    });
  }
  if (name === 'httpstatus' || name === 'headers') {
    const url = q.startsWith('http') ? q : 'https://' + q;
    if (!q) return usage('<website>');
    try { const r = await http.get(url, { validateStatus: () => true, maxRedirects: 5 });
      return send(`🌐 ${url}\nStatus: *${r.status}*\nServer: ${r.headers.server || '-'}\nContent-Type: ${r.headers['content-type'] || '-'}`);
    } catch (e) { return send('❌ Website unreachable.'); }
  }
  if (name === 'favicon') { const host = (q || 'google.com').replace(/^https?:\/\//, '').split('/')[0];
    return send(null, { image: { url: `https://www.google.com/s2/favicons?domain=${host}&sz=128` }, caption: `🌐 Favicon: ${host}` + FOOTER }); }
  if (name === 'portcheck') { const [host, port] = q.split(/\s+/); if (!host) return usage('<host> <port>');
    const net = require('net');
    return new Promise(resolve => {
      const s = net.connect(parseInt(port) || 80, host);
      s.setTimeout(5000);
      s.on('connect', () => { s.end(); resolve(send(`✅ ${host}:${port || 80} is OPEN`)); });
      s.on('error', () => resolve(send(`❌ ${host}:${port || 80} is CLOSED/unreachable`)));
      s.on('timeout', () => { s.destroy(); resolve(send(`⏱️ ${host}:${port || 80} timed out`)); });
    }); }
  if (name === 'maclookup') { if (need()) return; try { const d = await get(`https://api.macvendors.com/${encodeURIComponent(q)}`);
    return send(`🖧 MAC vendor: *${d}*`); } catch (e) { return send('❌ MAC vendor not found.'); } }
  if (name === 'useragent') return send('🌐 Your WhatsApp client connects as a linked device. Bot server: Node ' + process.version);
  if (name === 'tempmail') {
    try { const d = await get('https://www.1secmail.com/api/v1/?action=genRandomMailbox&count=1');
      return send(`📧 Temporary email: *${d[0]}*\nInbox: https://www.1secmail.com (login with this address)\n⚠️ Do not use for important accounts.`); }
    catch (e) { return send('❌ Temp mail service busy.'); }
  }
  if (name === 'fakename' || name === 'fakeaddress') {
    const first = pick(['Ali','Ahmed','Fatima','Ayesha','Bilal','Hassan','Maryam','Usman']);
    const last = pick(['Khan','Ahmed','Malik','Shah','Iqbal','Raza']);
    if (name === 'fakename') return send(`🎭 Fictional sample name: *${first} ${last}*\n(For testing/forms demo only)`);
    return send(`🎭 Fictional sample address:\n${1 + Math.floor(Math.random() * 200)} ${pick(['Main Street','Model Town','Satellite Town'])}, ${pick(['Lahore','Karachi','Islamabad','Faisalabad'])}, Pakistan\n(For testing/demo only)`);
  }
  // Calculators
  const n = args.map(Number);
  const calc2 = (label, val, unit) => send(`🧮 ${label}: *${Number(val.toFixed(2)).toLocaleString()}${unit || ''}*`);
  if (name === 'agecalc') { const y = parseInt(q); if (!y) return usage('<birth year>'); return calc2('Age', new Date().getFullYear() - y, ' years'); }
  if (name === 'datecalc') { const d = new Date(q); if (isNaN(d)) return usage('2026-12-31');
    return send(`📅 Days from today: *${Math.ceil((d - Date.now()) / 86400000)}*`); }
  if (name === 'percentage') { if (!(n[0] >= 0) || !n[1]) return usage('<part> <total>'); return calc2('Percentage', n[0] / n[1] * 100, '%'); }
  if (name === 'discount') { if (!n[0] || !(n[1] >= 0)) return usage('<price> <discount %>');
    return send(`🏷️ Price: ${n[0]}\nDiscount ${n[1]}%: -${(n[0] * n[1] / 100).toFixed(2)}\nFinal: *${(n[0] * (1 - n[1] / 100)).toFixed(2)}*`); }
  if (name === 'tipcalc') { if (!n[0]) return usage('<bill> <tip %>'); const tip = n[0] * ((n[1] || 10) / 100);
    return send(`💵 Bill: ${n[0]}\nTip: ${tip.toFixed(2)}\nTotal: *${(n[0] + tip).toFixed(2)}*`); }
  if (name === 'loancalc' || name === 'emicalc') { if (!n[0] || !n[1] || !n[2]) return usage('<amount> <rate %> <years>');
    const r = n[1] / 1200, m = n[2] * 12, emi = n[0] * r * Math.pow(1 + r, m) / (Math.pow(1 + r, m) - 1);
    return send(`🏦 Monthly EMI: *${emi.toFixed(2)}*\nTotal payable: ${(emi * m).toFixed(2)}`); }
  if (name === 'taxcalc') { if (!n[0]) return usage('<income>'); const rate = n[0] <= 600000 ? 0 : n[0] <= 1200000 ? 5 : n[0] <= 2200000 ? 15 : 25;
    return send(`🧾 Approx tax slab: ${rate}%\nTax: *${(n[0] * rate / 100).toLocaleString()}* (estimate only)`); }
  if (name === 'salarycalc') { if (!n[0]) return usage('<monthly salary>');
    return send(`💼 Monthly: ${n[0].toLocaleString()}\nYearly: *${(n[0] * 12).toLocaleString()}*\nDaily (30d): ${(n[0] / 30).toFixed(2)}`); }
  if (name === 'profitcalc') { if (!n[0] || !n[1]) return usage('<cost> <selling>');
    return send(`📈 Profit: *${(n[1] - n[0]).toLocaleString()}* (${((n[1] - n[0]) / n[0] * 100).toFixed(1)}%)`); }
  if (name === 'interestcalc') { if (!n[0] || !n[1] || !n[2]) return usage('<principal> <rate %> <years>');
    return calc2('Simple interest', n[0] * n[1] * n[2] / 100); }
  if (name === 'areacalc') { if (!n[0] || !n[1]) return usage('<length> <width>'); return calc2('Area', n[0] * n[1], ' sq units'); }
  if (name === 'speedcalc') { if (!n[0] || !n[1]) return usage('<distance km> <hours>'); return calc2('Speed', n[0] / n[1], ' km/h'); }
  if (name === 'fuelcalc') { if (!n[0] || !n[1]) return usage('<distance km> <km per litre>');
    return calc2('Fuel needed', n[0] / n[1], ' litres'); }
  if (name === 'roman') { let v = parseInt(q); if (!v || v < 1 || v > 3999) return usage('<1-3999>');
    const table = [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];
    let out = ''; for (const [numv, sym] of table) while (v >= numv) { out += sym; v -= numv; }
    return send(`🏛️ ${q} = *${out}*`); }
  if (name === 'hexcolor' || name === 'rgbcolor' || name === 'gradient' || name === 'palette') {
    const hex = () => '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0');
    if (name === 'palette') { const colors = Array.from({ length: 5 }, hex);
      return send(null, { image: { url: `https://placehold.co/1000x300/${colors[0].slice(1)}/png` }, caption: '🎨 Palette: ' + colors.join(' ') + FOOTER }); }
    if (name === 'gradient') return send(`🌈 Gradient CSS:\nbackground: linear-gradient(45deg, ${hex()}, ${hex()});`);
    const c = q && /^#?[0-9a-f]{6}$/i.test(q.trim()) ? '#' + q.trim().replace('#', '') : hex();
    const r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16), b = parseInt(c.slice(5, 7), 16);
    return send(null, { image: { url: `https://placehold.co/600x400/${c.slice(1)}/png` }, caption: `🎨 ${c.toUpperCase()} = rgb(${r}, ${g}, ${b})` + FOOTER });
  }
  return send(`🛠️ .${name} is active. Type .menu for usage.`);
}

/* ================= Group (40) ================= */
const GROUP_TOGGLES = ['antispam','antibot','antiflood','antimention','antiword','antisticker','antiimage',
  'antivideo','antiaudio','antidocument','anticontact','antilocation','antipoll','antiforward','slowmode'];
async function handleGroup(name, q, send, sock, from, msg, ctx, usage) {
  const b = extraStore(ctx);
  const isAdmin = !!ctx.isAdmin, isGroup = !!ctx.isGroup, isOwner = !!ctx.isOwner;
  const groupOnly = () => { if (!isGroup) { send('❌ This command works in groups only.'); return true; } return false; };
  const adminOnly = () => { if (groupOnly()) return true; if (!isAdmin && !isOwner) { send('❌ Only group admins can use this command.'); return true; } return false; };
  const tj = targetJid(msg, ctx.args);
  if (GROUP_TOGGLES.includes(name)) {
    if (adminOnly()) return;
    b.group[from] = b.group[from] || {};
    b.group[from][name] = q ? q === 'on' : !b.group[from][name];
    ctx.saveBotData && ctx.saveBotData();
    return send(`🛡️ .${name} is now *${b.group[from][name] ? 'ON' : 'OFF'}* in this group.`);
  }
  if (name === 'groupsettings') { if (groupOnly()) return; const s = b.group[from] || {};
    return send('⚙️ *Group Settings*\n' + GROUP_TOGGLES.map(t => `${t}: ${s[t] ? 'ON' : 'OFF'}`).join('\n')); }
  if (name === 'rules' || name === 'setrules') {
    if (groupOnly()) return;
    if (name === 'setrules') { if (adminOnly()) return; if (!q) return usage('<rules text>');
      b.rules[from] = q; ctx.saveBotData && ctx.saveBotData(); return send('✅ Group rules saved. Use .rules'); }
    return send('📜 *Group Rules*\n' + (b.rules[from] || '1. Respect everyone.\n2. No spam.\n3. No abuse.'));
  }
  if (name === 'vote') {
    const parts = q.split('|').map(s => s.trim()).filter(Boolean);
    return sock.sendMessage(from, { poll: { name: parts[0] || 'Vote', values: (parts.slice(1).length ? parts.slice(1) : ['Yes', 'No']).slice(0, 12), selectableCount: 1 } });
  }
  if (name === 'grouplink') { if (groupOnly()) return;
    try { const code = await sock.groupInviteCode(from); return send(`🔗 https://chat.whatsapp.com/${code}`); }
    catch (e) { return send('❌ Bot must be admin to get invite link.'); } }
  if (name === 'mute' || name === 'unmute') { if (adminOnly()) return;
    await sock.groupSettingUpdate(from, name === 'mute' ? 'announcement' : 'not_announcement');
    return send(name === 'mute' ? '🔇 Group muted — only admins can send.' : '🔊 Group unmuted.'); }
  if (name === 'pin' || name === 'unpin') { if (groupOnly()) return;
    try { await sock.chatModify({ pin: name === 'pin' }, from); return send(name === 'pin' ? '📌 Chat pinned.' : '📌 Chat unpinned.'); }
    catch (e) { return send('📌 Long-press the message in WhatsApp → Pin to pin it in the group.'); } }
  if (name === 'delete' || name === 'purge') {
    if (adminOnly()) return;
    const ci = ctxInfo(msg);
    if (!ci.stanzaId) return send('❌ Reply to the message you want to delete with .delete');
    try { await sock.sendMessage(from, { delete: { remoteJid: from, id: ci.stanzaId, participant: ci.participant, fromMe: false } });
      return send('🗑️ Message deleted.'); }
    catch (e) { return send('❌ Could not delete (bot must be admin).'); }
  }
  if (['membercount','admincount','groupage','groupowner'].includes(name)) {
    if (groupOnly()) return;
    const md = await sock.groupMetadata(from);
    if (name === 'membercount') return send(`👥 Members: *${md.participants.length}*`);
    if (name === 'admincount') return send(`👑 Admins: *${md.participants.filter(p => p.admin).length}*`);
    if (name === 'groupowner') return send(`👑 Group owner: ${md.owner ? tag(md.owner) : 'unknown'}`, null, md.owner ? [md.owner] : []);
    return send(`👥 *${md.subject}*\nCreated: ${md.creation ? new Date(md.creation * 1000).toLocaleDateString() : '-'}`);
  }
  if (name === 'warnlist' || name === 'clearwarns') {
    if (groupOnly()) return;
    const warns = (ctx.botData.bunty && ctx.botData.bunty.warns) || {};
    const mine = Object.entries(warns).filter(([k]) => k.startsWith(from + ':'));
    if (name === 'clearwarns') { if (adminOnly()) return;
      mine.forEach(([k]) => delete warns[k]); ctx.saveBotData && ctx.saveBotData();
      return send('✅ All warnings cleared in this group.'); }
    return send(mine.length ? '⚠️ *Warnings*\n' + mine.map(([k, v]) => `${tag(k.split(':')[1])}: ${v}/3`).join('\n') : '✅ No warnings in this group.',
      null, mine.map(([k]) => k.split(':')[1]));
  }
  if (name === 'mutemember' || name === 'unmutemember') {
    if (adminOnly()) return; if (!tj) return usage('@user');
    b.muted[from + ':' + tj] = name === 'mutemember';
    ctx.saveBotData && ctx.saveBotData();
    return send(`${name === 'mutemember' ? '🔇 Muted' : '🔊 Unmuted'} ${tag(tj)} (bot will ignore their commands)`, null, [tj]);
  }
  if (['tagadmins','tagmembers','mentionall','announcement'].includes(name)) {
    if (groupOnly()) return;
    const md = await sock.groupMetadata(from);
    const ids = name === 'tagadmins' ? md.participants.filter(p => p.admin).map(p => p.id) : md.participants.map(p => p.id);
    const text = name === 'announcement' ? `📢 *Announcement*\n${q || ''}` : `📢 ${q || name}`;
    return sock.sendMessage(from, { text: text + '\n\n' + ids.map(i => '@' + i.split('@')[0]).join(' ') + FOOTER, mentions: ids }, { quoted: msg });
  }
  if (name === 'setgrouppic' || name === 'removegrouppic') {
    if (adminOnly()) return;
    if (name === 'removegrouppic') { try { await sock.removeProfilePicture(from); } catch (e) {} return send('✅ Group picture removed.'); }
    const buf = await downloadQuoted(msg, sock);
    if (!buf) return send('❌ Reply to an image with .setgrouppic');
    await sock.updateProfilePicture(from, buf);
    return send('✅ Group picture updated.');
  }
  return send(`👥 .${name} is active. Type .menu for usage.`);
}

/* ================= Islamic (40) ================= */
async function namazTimes(city) {
  const now = new Date();
  const ds = `${now.getDate()}-${now.getMonth() + 1}-${now.getFullYear()}`;
  const d = await get(`https://api.aladhan.com/v1/timingsByCity/${ds}?city=${encodeURIComponent(city)}&country=Pakistan&method=1`);
  return d.data;
}
async function handleIslamic(name, q, send, sock, from, msg, usage) {
  if (['azan','namaztime','nextprayer','fajr','dhuhr','asr','maghrib','isha','sehar','iftar','ramadan','jumma'].includes(name)) {
    const city = q || 'Karachi';
    const data = await namazTimes(city);
    const t = data.timings;
    if (['fajr','dhuhr','asr','maghrib','isha'].includes(name)) {
      const key = name[0].toUpperCase() + name.slice(1);
      return send(`🕌 ${key} in ${city}: *${t[key]}*`);
    }
    if (name === 'sehar') return send(`🌙 Sehri ends (Fajr) in ${city}: *${t.Fajr}*\nImsak: ${t.Imsak}`);
    if (name === 'iftar') return send(`🌙 Iftar (Maghrib) in ${city}: *${t.Maghrib}*`);
    if (name === 'nextprayer') {
      const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
      const order = ['Fajr','Dhuhr','Asr','Maghrib','Isha'];
      const next = order.find(p => { const [h, m] = t[p].split(':').map(Number); return h * 60 + m > nowMin; }) || 'Fajr';
      return send(`🕌 Next prayer in ${city}: *${next} at ${t[next]}*`);
    }
    return send(`🕌 *Namaz Times — ${city}*\nFajr: ${t.Fajr}\nSunrise: ${t.Sunrise}\nDhuhr: ${t.Dhuhr}\nAsr: ${t.Asr}\nMaghrib: ${t.Maghrib}\nIsha: ${t.Isha}\n📅 Hijri: ${data.date && data.date.hijri ? `${data.date.hijri.day} ${data.date.hijri.month.en} ${data.date.hijri.year}` : '-'}` +
      (name === 'jumma' ? '\n\n🕌 Jummah Mubarak! Remember Surah Al-Kahf today.' : '') +
      (name === 'ramadan' ? `\n\n🌙 Sehri ends: ${t.Fajr} • Iftar: ${t.Maghrib}` : ''));
  }
  if (name === 'qibla') {
    const city = q || 'Karachi';
    try {
      const geo = await get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`);
      const place = geo.results && geo.results[0];
      if (!place) return send('❌ City not found. Try .qibla Karachi');
      const d = await get(`https://api.aladhan.com/v1/qibla/${place.latitude}/${place.longitude}`);
      return send(`🧭 Qibla direction from ${place.name}: *${Number(d.data.direction).toFixed(1)}°* from North.`);
    } catch (e) { return send('🧭 Qibla from Pakistan is roughly West-Northwest (~260°).'); }
  }
  if (name === 'quran' || name === 'ayah' || name === 'ayahurdu' || name === 'quranurdu' || name === 'tafseer') {
    const ref = q && /^\d+:\d+$/.test(q) ? q : '13:28';
    const edition = name.includes('urdu') ? 'ur.jalandhry' : 'en.asad';
    try { const d = await get(`https://api.alquran.cloud/v1/ayah/${ref}/${edition}`);
      return send(`📖 *Quran ${ref}* (${d.data.surah.englishName})\n"${d.data.text}"` +
        (name === 'tafseer' ? '\n\nFor detailed tafseer, read Tafseer Ibn Kathir with a qualified teacher.' : ''));
    } catch (e) { return send('📖 "Verily, in the remembrance of Allah do hearts find rest." (Quran 13:28)'); }
  }
  if (name === 'hadith') return send('📖 ' + pick([
    '"The best among you are those who learn the Quran and teach it." (Bukhari)',
    '"Make things easy and do not make them difficult." (Bukhari)',
    '"Purity is half of faith." (Muslim)',
    '"The most beloved deeds to Allah are those done most consistently, even if small." (Bukhari)']));
  if (name === 'islamicquote') return send('🕌 ' + pick([
    '"Indeed, Allah is with the patient." (Quran 2:153)',
    '"So remember Me; I will remember you." (Quran 2:152)',
    '"Allah does not burden a soul beyond that it can bear." (Quran 2:286)']));
  if (name === 'allah99') { const n = Math.min(99, Math.max(1, parseInt(q) || 1 + Math.floor(Math.random() * 99)));
    const d = await get(`https://api.aladhan.com/v1/asmaAlHusna/${n}`); const x = d.data[0];
    return send(`🕌 *${n}. ${x.name}* (${x.transliteration})\nMeaning: ${x.en.meaning}`); }
  if (name === 'zakatcalc') { const amt = parseFloat(q); if (!amt) return usage('<savings amount>');
    return send(`🕌 Zakat (2.5%) on ${amt.toLocaleString()} = *${(amt * 0.025).toLocaleString()}*`); }
  if (name === 'surahmp3' || name === 'tilawat') {
    const n = Math.min(114, Math.max(1, parseInt(q) || 1));
    return sock.sendMessage(from, { audio: { url: `https://cdn.islamic.network/quran/audio-surah/128/ar.alafasy/${n}.mp3` }, mimetype: 'audio/mpeg', ptt: false }, { quoted: msg });
  }
  if (name === 'naat') {
    const yts = require('yt-search');
    const r = await yts((q || 'naat sharif') + ' naat');
    const v = (r.videos || []).slice(0, 5);
    return send('🕌 *Naat*\n\n' + v.map((x, i) => `${i + 1}. ${x.title}\n${x.url}`).join('\n\n') + '\n\nUse .play <name> to listen.');
  }
  if (['islamicwallpaper','islamicdp'].includes(name)) {
    const buf = await textImage(q || 'الله', '#ffd54f', '#0a2e1a', 1024, 1024, 'ALI KING MD');
    return sock.sendMessage(from, { image: buf, caption: `🕌 .${name}` + FOOTER }, { quoted: msg });
  }
  const guides = {
    prophet: '🕌 *Prophet Muhammad ﷺ*\nBorn in Makkah, 570 CE. The final Messenger of Allah, a mercy to the worlds (Quran 21:107).',
    sunnah: '🕌 *Sunnah*\nThe way of the Prophet ﷺ: smile, use miswak, eat with right hand, say Bismillah, visit the sick, keep ties of kinship.',
    hajj: '🕌 *Hajj*\n8-13 Dhul Hijjah: Ihram, Tawaf, Sa\'i, Arafat (9th), Muzdalifah, Mina, Rami, sacrifice, farewell Tawaf.',
    umrah: '🕌 *Umrah*\nIhram from Miqat, Tawaf of Kaaba (7 rounds), Sa\'i between Safa and Marwah, then haircut.',
    seerat: '🕌 *Seerat*\nRead "Ar-Raheeq Al-Makhtum" (The Sealed Nectar) for the life of the Prophet ﷺ.',
    durood2: '🕌 *Durood Sharif*\nAllahumma salli ala Muhammadin wa ala aali Muhammad, kama sallaita ala Ibrahima wa ala aali Ibrahim.',
    kalima2: '🕌 *Second Kalima (Shahada)*\nAshhadu an la ilaha illallah, wa ashhadu anna Muhammadan abduhu wa rasuluh.',
    eid: '🌙 *Eid*\nEid ul Fitr after Ramadan, Eid ul Adha on 10 Dhul Hijjah. Sunnah: ghusl, best clothes, Takbeer, Eid prayer, greet everyone.',
    fitrana: '🕌 *Fitrana (Zakat ul Fitr)*\nGiven before Eid prayer for every family member, approx 2.5kg wheat/rice or its value. Confirm local rate.',
    ghusal: '🕌 *Ghusl*\nIntention, wash hands, private parts, wudu, pour water over head 3 times, then whole body ensuring water reaches everywhere.',
    sahaba: '🕌 *Sahaba (RA)*\nThe Companions of the Prophet ﷺ — Abu Bakr, Umar, Uthman and Ali (RA) were the first four caliphs.',
    islamichistory: '🕌 *Islamic History*\n610 CE first revelation, 622 CE Hijrah to Madinah, 632 CE passing of the Prophet ﷺ, then the Rashidun Caliphate.',
    tayammum: '🕌 *Tayammum*\nWhen water is unavailable: intention, strike clean earth, wipe face and hands.'
  };
  return send(guides[name] || `🕌 .${name} — use .namaz, .quran, .hadith, .dua for more.`);
}

/* ================= Audio / Voice (40) ================= */
const AUDIO_FILTERS = {
  bass: 'bass=g=15', nightcore: 'asetrate=44100*1.25,aresample=44100,atempo=1.06',
  slow: 'atempo=0.7', slowed: 'atempo=0.8', fast: 'atempo=1.5', spedup: 'atempo=1.3',
  reverseaudio: 'areverse', robot: 'afftfilt=real=\'hypot(re,im)*sin(0)\':imag=\'hypot(re,im)*cos(0)\':win_size=512:overlap=0.75',
  chipmunk: 'asetrate=44100*1.6,aresample=44100', deep: 'asetrate=44100*0.7,aresample=44100',
  echo: 'aecho=0.8:0.9:1000:0.3', reverb: 'aecho=0.8:0.88:60:0.4', earrape: 'volume=4',
  volume: 'volume=2', pitch: 'asetrate=44100*1.2,aresample=44100', daycore: 'asetrate=44100*0.8,aresample=44100',
  vaporwave: 'asetrate=44100*0.75,aresample=44100,aecho=0.8:0.9:500:0.3', lofi: 'lowpass=f=3000,volume=0.9',
  '8daudio': 'apulsator=hz=0.125', surround: 'stereotools=mlev=0.015625', mono: 'pan=mono|c0=0.5*c0+0.5*c1',
  stereo: 'stereotools=mode=lr>rr', fadein: 'afade=t=in:st=0:d=3', fadeout: 'areverse,afade=t=in:st=0:d=3,areverse',
  trimmp3: 'atrim=0:30', cutaudio: 'atrim=0:15', extractaudio: null, mergeaudio: null
};
const TTS_LANGS = { ttsurdu: 'ur', ttsenglish: 'en', ttsarabic: 'ar', ttshindi: 'hi', voice: 'en', voicenote: 'en',
  ttsfemale: 'en', ttsmale: 'en-GB', ttsrobot: 'en', ttsslow: 'en', ttsfast: 'en' };
async function handleAudio(name, q, send, sock, from, msg, usage) {
  if (TTS_LANGS[name]) {
    if (!q) return usage('<text>');
    const lang = TTS_LANGS[name];
    return sock.sendMessage(from, { audio: { url: `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encodeURIComponent(q.slice(0, 200))}` }, mimetype: 'audio/mpeg', ptt: true }, { quoted: msg });
  }
  if (name === 'soundeffect') {
    try {
      const tone = await ffmpegConvert(Buffer.alloc(0), 'mp3', 'mp3').catch(() => null);
      if (!tone) throw new Error('no tone');
    } catch (e) {}
    return sock.sendMessage(from, { audio: { url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3' }, mimetype: 'audio/mpeg', ptt: false }, { quoted: msg });
  }
  let buf = await downloadQuoted(msg, sock);
  if (!buf && q) {
    // .chipmunk <song name> — pehle song lao (fast race), phir effect lagao
    try {
      const dl = require('./asitha');
      const found = await dl.resolveQuery(q);
      const { url } = await dl.raceMediaUrl(found.url, true, found.title);
      const r = await http.get(url, { responseType: 'arraybuffer', timeout: 60000, maxContentLength: 16 * 1024 * 1024 });
      buf = Buffer.from(r.data);
      if (!buf.length) throw new Error('empty song');
    } catch (e) {
      console.error('[AUDIO]', name, 'song fetch failed:', e.message);
      return send(`❌ Song nahi mila. Doosra naam try karo, ya audio par reply karke .${name} likho.`);
    }
  }
  if (!buf) return send(`❌ Audio par reply karke .${name} likho, ya .${name} <song name> likho.`);
  try {
    const out = await ffmpegConvert(buf, 'mp3', 'mp3', AUDIO_FILTERS[name] || undefined);
    return sock.sendMessage(from, { audio: out, mimetype: 'audio/mpeg', ptt: name !== 'extractaudio' }, { quoted: msg });
  } catch (e) { console.error('[AUDIO]', name, 'ffmpeg failed:', e.message); return send('❌ Audio effect failed. Try a shorter audio.'); }
}

/* ================= Sticker (36) ================= */
async function handleSticker(name, q, send, sock, from, msg, usage) {
  const sharp = require('sharp');
  const textSticker = async (text, fg, bg) => {
    const svg = `<svg width="512" height="512"><rect width="100%" height="100%" fill="${bg}"/>
      <text x="50%" y="52%" font-size="64" font-family="sans-serif" font-weight="bold" fill="${fg}"
      stroke="#000" stroke-width="2" text-anchor="middle">${esc(text.slice(0, 30))}</text></svg>`;
    const out = await sharp(Buffer.from(svg)).webp().toBuffer();
    return sock.sendMessage(from, { sticker: out }, { quoted: msg });
  };
  const TEXT_STICKERS = { ttp:['#000','#fff'], textsticker:['#25D366','transparent'], whitesticker:['#fff','#111'],
    blacksticker:['#111','#fff'], neonsticker:['#0f0','#001a00'], goldsticker:['#ffd700','#1a1400'],
    namesticker:['#fff','#283593'], quotesticker:['#fff','#37474f'], birthdaysticker:['#ff4081','#fff3e0'],
    eidsticker:['#ffd54f','#0a2e1a'], ramadansticker:['#ffd54f','#102a43'], jummasticker:['#ffd54f','#0a2e1a'],
    goodmorningsticker:['#ff9800','#fff8e1'], goodnightsticker:['#b39ddb','#12002e'], islamicsticker:['#ffd54f','#0a2e1a'] };
  if (TEXT_STICKERS[name]) {
    if (!q) return usage('<text>');
    const [fg, bg] = TEXT_STICKERS[name];
    return textSticker(q, fg, bg === 'transparent' ? '#00000000' : bg);
  }
  const WAIFU_STICKERS = { animesticker:'waifu', waifusticker:'waifu', nekosticker:'neko', cutesticker:'neko',
    lovesticker:'hug', happysticker:'happy', sadsticker:'cry', angrysticker:'bonk', funnysticker:'smug' };
  if (WAIFU_STICKERS[name] || name === 'stickersearch' || name === 'memesticker') {
    try {
      let url;
      if (name === 'memesticker') { const d = await get('https://meme-api.com/gimme'); url = d.url; }
      else if (name === 'stickersearch') url = `https://picsum.photos/512/512?random=${Date.now()}`;
      else { const d = await get(`https://api.waifu.pics/sfw/${WAIFU_STICKERS[name]}`); url = d.url; }
      const r = await http.get(url, { responseType: 'arraybuffer' });
      const out = await sharp(Buffer.from(r.data)).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp().toBuffer();
      return sock.sendMessage(from, { sticker: out }, { quoted: msg });
    } catch (e) { return send('❌ Sticker service busy. Try again.'); }
  }
  if (name === 'catsticker' || name === 'dogsticker' || name === 'pandasticker' || name === 'emojisticker') {
    try {
      let url;
      if (name === 'catsticker') url = (await get('https://api.thecatapi.com/v1/images/search'))[0].url;
      else if (name === 'dogsticker') url = (await get('https://dog.ceo/api/breeds/image/random')).message;
      else if (name === 'emojisticker') url = `https://placehold.co/512x512/25D366/ffffff/png?text=${encodeURIComponent(q || '😀')}`;
      else url = 'https://placehold.co/512x512/111111/ffffff/png?text=🐼';
      const r = await http.get(url, { responseType: 'arraybuffer' });
      const out = await sharp(Buffer.from(r.data)).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp().toBuffer();
      return sock.sendMessage(from, { sticker: out }, { quoted: msg });
    } catch (e) { return send('❌ Sticker service busy. Try again.'); }
  }
  // Quoted-image sticker variants.
  const buf = await downloadQuoted(msg, sock);
  if (!buf) return send(`❌ Reply to an image with .${name}`);
  let img = sharp(buf).resize(512, 512, { fit: name === 'cropsticker' ? 'cover' : 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } });
  if (name === 'roundsticker' || name === 'bordersticker') {
    const base = await sharp(buf).resize(512, 512, { fit: 'cover' }).png().toBuffer();
    const overlay = name === 'roundsticker'
      ? `<svg width="512" height="512"><circle cx="256" cy="256" r="256" fill="#fff"/></svg>`
      : `<svg width="512" height="512"><rect x="8" y="8" width="496" height="496" fill="none" stroke="#25D366" stroke-width="16"/></svg>`;
    const out = await sharp(base).composite([{ input: Buffer.from(overlay), blend: name === 'roundsticker' ? 'dest-in' : 'over' }]).webp().toBuffer();
    return sock.sendMessage(from, { sticker: out }, { quoted: msg });
  }
  if (name === 'gifsticker') return send('🏷️ Send a GIF/video and reply .sticker — WhatsApp animated stickers need a short video (max 6s).');
  const out = await img.webp().toBuffer();
  return sock.sendMessage(from, { sticker: out }, { quoted: msg });
}

/* ================= Dispatch ================= */
async function handleExtraInner(name, sock, from, msg, ctx) {
  ctx = ctx || {}; ctx.args = ctx.args || []; ctx.q = ctx.q || ctx.args.join(' ');
  const q = ctx.q.trim();
  const send = async (text, payload, mentions) => {
    const p = applyFooter(payload || { text: withFooter(text) });
    if (mentions && mentions.length) p.mentions = mentions;
    return sock.sendMessage(from, p, { quoted: msg });
  };
  const usage = u => send(`❌ Usage: .${name} ${u}`);
  try {
    switch (registry[name]) {
      case 'ai': return await handleAI(name, q, send, sock, from, msg, usage);
      case 'download': return await handleDownload(name, q, send, sock, from, msg, usage);
      case 'image': return await handleImage(name, q, send, sock, from, msg, usage);
      case 'fun': return await handleFun(name, q, send, sock, from, msg, ctx, usage);
      case 'tools': return await handleTools(name, q, send, sock, from, msg, ctx, usage);
      case 'group': return await handleGroup(name, q, send, sock, from, msg, ctx, usage);
      case 'islamic': return await handleIslamic(name, q, send, sock, from, msg, usage);
      case 'audio': return await handleAudio(name, q, send, sock, from, msg, usage);
      case 'sticker': return await handleSticker(name, q, send, sock, from, msg, usage);
      default: return send(`❌ .${name} — sahi usage ke liye .menu dekho.`);
    }
  } catch (e) {
    try { console.error('[CMD]',name,e.message); await sock.sendMessage(from, { text: `❌ .${name} abhi nahi chala, thori dair baad try karo.\nType .menu for all commands.` + FOOTER }, { quoted: msg }); } catch (_) {}
  }
};

module.exports = async function handleExtra(name, sock, from, msg, ctx) {
  try { return await handleExtraInner(name, sock, from, msg, ctx); }
  catch (e) {
    console.error('[CMD]', name, e && e.message);
    try { await sock.sendMessage(from, { text: '❌ .' + name + ' abhi nahi chala, thori dair baad try karo.\nType .menu for all commands.' + FOOTER }, { quoted: msg }); } catch (_) {}
  }
};
