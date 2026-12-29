'use strict';
/* ALI KING MD — har command par category ke hisab se reaction.
   .menu = 🏷️ (Ahmad order). Reaction reply se pehle jata hai,
   fail ho to silent — command kabhi reaction ki wajah se nahi rukta. */
const menuData = require('./menuData.json');

// Category -> emoji (menuData.json ke category names)
const CATEGORY_EMOJI = {
  ai: '🤖',
  download: '⬇️',      // downloader
  sticker: '🏷️',
  group: '👥',
  admin: '👥',
  owner: '👑',
  fun: '😂',
  islamic: '🕌',
  tools: '🛠️',
  utility: '🛠️',
  image: '🖼️',
  audio: '🔊',
  games: '🎮',
  anime: '🎌',
  love: '💖',
  emotions: '😍',
  settings: '⚙️',
  system: '⚡',
  search: '🔍',
  general: '⚡',
  main: '⚡',
};

// Exact command overrides — category se zyada specific reaction
const COMMAND_EMOJI = {
  menu: '🏷️',
  play: '🎵', song: '🎵', ytaudio: '🎵', ytmp3: '🎵', mp3dl: '🎵',
  tiktokmp3: '🎵', fbmp3: '🎵', lyricsdl: '🎵', soundcloud: '🎵', spotify: '🎵',
  video: '🎬', ytvideo: '🎬', ytmp4: '🎬', mp4dl: '🎬', tiktokvideo: '🎬',
  fbvideo: '🎬', igvideo: '🎬', twittervideo: '🎬', drama: '🎬', reel: '🎬', reels: '🎬',
  // economy
  expense: '💰', salarycalc: '💰', profitcalc: '💰', currency: '💰',
  goldrate: '💰', discount: '💰', interestcalc: '💰', loancalc: '💰',
  emicalc: '💰', zakatcalc: '💰', fuelcalc: '💰',
  // games (fun category mein hain lekin game hain)
  coinflip: '🎮', dice: '🎮', rps: '🎮', tictactoe: '🎮', hangman: '🎮',
  quiz: '🎮', quizgame: '🎮', trivia: '🎮', trivia2: '🎮', blackjack: '🎮',
  slots: '🎮', roulette: '🎮', sudoku: '🎮', crossword: '🎮', wordgame: '🎮',
  guessnumber: '🎮', emojigame: '🎮', memorygame: '🎮', reactiongame: '🎮',
  vv: '👁️', vv2: '👁️',
  ping: '⚡', ping2: '⚡', pings: '⚡', alive: '⚡', online: '⚡',
};

// command name -> category (menuData se, ek dafa build)
const COMMAND_CATEGORY = {};
for (const cat of menuData) {
  for (const cmd of cat.commands || []) COMMAND_CATEGORY[String(cmd).toLowerCase()] = cat.name;
}

function emojiForCommand(name) {
  const cmd = String(name || '').toLowerCase().trim();
  if (!cmd) return '⚡';
  if (COMMAND_EMOJI[cmd]) return COMMAND_EMOJI[cmd];
  const cat = COMMAND_CATEGORY[cmd];
  if (cat && CATEGORY_EMOJI[cat]) return CATEGORY_EMOJI[cat];
  // menuData mein na ho to naam se andaza (naye commands ke liye)
  if (cmd.endsWith('ai') || ['gpt', 'gemini', 'deepseek', 'llama', 'qwen', 'copilot', 'chatbot', 'alikingai','buntyai'].includes(cmd)) return '🤖';
  if (cmd.includes('sticker')) return '🏷️';
  if (/quran|hadith|dua|namaz|islam|allah|azan|surah|zikr|tasbeeh/.test(cmd)) return '🕌';
  if (/video|reel|movie/.test(cmd)) return '🎬';
  if (/song|audio|music|mp3|voice|tts/.test(cmd)) return '🎵';
  if (/dl$|download|tiktok|instagram|facebook|youtube|yt/.test(cmd)) return '⬇️';
  if (/money|balance|wallet|bank|coin|pay|shop|economy/.test(cmd)) return '💰';
  if (/game|quiz|dice|slot/.test(cmd)) return '🎮';
  if (/group|tag|kick|promote|demote|admin|warn|mute|lock/.test(cmd)) return '👥';
  if (/owner|broadcast|restart|ban/.test(cmd)) return '👑';
  if (/joke|meme|roast|fun|love|crush|ship/.test(cmd)) return '😂';
  if (/pic|image|img|photo|logo|wallpaper|dp/.test(cmd)) return '🖼️';
  return '⚡';
}

// Command message par reaction bhejo. Fail/timeout = silent false.
async function reactToCommand(sock, from, msg, name, opts) {
  try {
    if (!sock || typeof sock.sendMessage !== 'function') return false;
    if (!from || !msg || !msg.key) return false;
    const emoji = emojiForCommand(name);
    const timeoutMs = (opts && opts.timeoutMs) || 2500;
    let timer = null;
    const timeout = new Promise(resolve => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    const sent = Promise.resolve()
      .then(() => sock.sendMessage(from, { react: { text: emoji, key: msg.key } }))
      .then(() => true)
      .catch(() => false);
    const ok = await Promise.race([sent, timeout]);
    if (timer) clearTimeout(timer);
    return ok;
  } catch (e) {
    return false;
  }
}

module.exports = { emojiForCommand, reactToCommand, CATEGORY_EMOJI, COMMAND_EMOJI };
