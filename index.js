require('dotenv').config();
const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const fs = require('fs-extra');
const path = require('path');
const axios = require('axios');
const TelegramBot = require('node-telegram-bot-api');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, makeCacheableSignalKeyStore, downloadContentFromMessage, jidNormalizedUser, Browsers, delay } = require('@whiskeysockets/baileys');
const P = require('pino');
const { OpenAI } = require('openai');
const { wrapSock } = require('./lib/footer'); // exact > *𝐴𝐿𝐼 𝐾𝐼𝑁𝐺 𝑀𝐷* footer on every send
const { reactToCommand } = require('./lib/cmdreact'); // har command par category reaction
const mongo = require('./lib/mongo'); // Mongo sessions+botData, file fallback

// Import Commands — dynamic: every commands/<name>.js (980 menu commands)
const commandFiles = {};
for (const f of fs.readdirSync(path.join(__dirname, 'commands')).filter(f => f.endsWith('.js'))) {
    commandFiles[f.replace(/\.js$/, '')] = require('./commands/' + f);
}
const { handleAutoread } = require('./lib/legacy/autoread');
const { handleStatusUpdate } = require('./lib/legacy/autostatus');
const antidelete = require('./lib/antidelete'); // proper: botData setting, same/private/inbox
const anticall = require('./lib/anticall');
const { CHANNEL_LINK } = require('./lib/channelreact');

const app = express();
const server = http.createServer(app);

// Telegram Bot Setup
const tgToken = process.env.TELEGRAM_BOT_TOKEN || "";
const tgBot = tgToken ? new TelegramBot(tgToken, { polling: true }) : { on(){}, sendMessage: async()=>{}, sendPhoto: async()=>{} };
if (!tgToken) console.log('[ALI KING MD] Telegram off hai — web pair use karo: /api/pair');

tgBot.on('message', async (msg) => {
    const chatId = msg.chat.id;
    const text = msg.text;

    if (text === '/start') {
        await tgBot.sendMessage(chatId,
            "╭━━━━━━━━━━━━━━━━━━╮\n" +
            "┃   ‎𓆩🇵🇰 𝐴𝐿𝐼 𝐾𝐼𝑁𝐺 𓆪 𝗠𝗗-𝗕𝗢𝗧   ┃\n" +
            "╰━━━━━━━━━━━━━━━━━━╯\n\n" +
            "✨ *Welcome!* Let's get your WhatsApp linked in a few seconds.\n\n" +
            "📱 *Send your WhatsApp number* in international format (no + or spaces):\n" +
            "`923001234567`\n\n" +
            "⚡ You'll instantly get a *pairing code* — enter it inside WhatsApp → *Linked Devices* → *Link with phone number*.\n\n" +
            "━━━━━━━━━━━━━━━━━━━━\n" +
            "🔗 Channel: " + CHANNEL_LINK,
            { parse_mode: 'Markdown' }
        );
        return;
    }

    if (/^\d+$/.test(text)) {
        const userId = chatId.toString();
        await resetSessionForFreshPair(userId, 'telegram-pair');
        sessions[userId] = new BotSession(userId);
        
        if (!botData.statusSettings[userId]) {
            botData.statusSettings[userId] = { 
                autoStatus: false,
                autoSeen: false,
                autoLike: false,
                autoDownload: false,
                isPublic: false
            };
            saveBotData();
        }

        await tgBot.sendMessage(chatId,
            `⏳ *Generating pairing code for* \`${text}\`\n_Please wait a moment..._`,
            { parse_mode: 'Markdown' }
        );
        sessions[userId].tgChatId = chatId;
        await sessions[userId].initialize(text);
    } else if (text && text !== '/start') {
        await tgBot.sendMessage(chatId,
            "⚠️ Please send a valid *WhatsApp number* (digits only, with country code).\n\nExample: `923001234567`",
            { parse_mode: 'Markdown' }
        );
    }
});
const io = socketIo(server, {
    cors: { origin: "*" },
    transports: ['websocket', 'polling']
});

let openai = null;
if (process.env.OPENAI_API_KEY) {
    try {
        openai = new OpenAI({
            apiKey: process.env.OPENAI_API_KEY,
            baseURL: process.env.AI_BASE_URL || "https://api.openai.com/v1"
        });
    } catch (e) {}
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
// static folder serve nahi karte — code/.env leak na ho, sirf '/' par index.html

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// ---- ALI KING MD web pair API (buntymd.vercel.app se pair) ----
const ALLOWED_ORIGINS = ['https://alimd.vercel.app','https://buntymd.vercel.app','http://localhost:3000','http://127.0.0.1:3000','http://localhost:3456'];
app.use((req,res,next)=>{
  const o=req.headers.origin;
  if(o && (ALLOWED_ORIGINS.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o))){
    res.setHeader('Access-Control-Allow-Origin',o);
    res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers','Content-Type');
  }
  if(req.method==='OPTIONS') return res.sendStatus(204);
  next();
});
const pairRate = new Map();
function pairRateOk(key, limit = 3, windowMs = 10 * 60 * 1000){
  const now=Date.now(), arr=(pairRate.get(key)||[]).filter(t=>now-t<windowMs);
  if(arr.length>=limit){ pairRate.set(key,arr); return false; }
  arr.push(now); pairRate.set(key,arr);
  if(pairRate.size>5000){ for(const [k,v] of pairRate){ if(!v.some(t=>now-t<windowMs)) pairRate.delete(k); } }
  return true;
}
function commandList(){
  try{ return require('fs').readdirSync(path.join(__dirname,'commands')).filter(f=>f.endsWith('.js')).map(f=>f.replace(/\.js$/,'')); }
  catch(e){ return []; }
}
app.get('/api/status',(req,res)=>{
  const cmds=commandList();
  res.json({ok:true,bot:'ALI KING MD',totalActive:Object.values(sessions).filter(s=>s.isConnected).length,commands:cmds.length,webPair:true});
});
app.get('/api/commands',(req,res)=>{
  const cmds=commandList();
  res.json({ok:true,count:cmds.length,commands:cmds.map(c=>'.'+c)});
});
app.post('/api/pair',async(req,res)=>{
  const number=String((req.body&&req.body.number)||'').replace(/\D/g,'');
  if(!/^\d{10,15}$/.test(number)) return res.status(400).json({ok:false,error:'Sahi WhatsApp number likho country code ke saath, maslan 923001234567'});
  try{
    const userId=number;
    // PAIR GUARD: connected number ki session koi ajnabi sirf number daal
    // kar reset/kick nahi kar sakta. Connected hai to alreadyConnected
    // jawab, session bilkul touch nahi hogi.
    const existing=sessions[userId];
    if(existing && existing.isConnected && !existing.destroyed){
      return res.json({ok:true,alreadyConnected:true,number,message:'Ye number pehle se connected hai ✅ Bot chal raha hai, dobara pair ki zaroorat nahi.'});
    }
    // Rate limit: ek number par 3 tries / 10 min, ek IP se 10 tries / 10 min.
    const ip=String(req.headers['x-forwarded-for']||req.ip||req.socket?.remoteAddress||'unknown').split(',')[0].trim();
    if(!pairRateOk('num:'+userId,3) || !pairRateOk('ip:'+ip,10)){
      return res.status(429).json({ok:false,error:'Bohat zyada tries ho gayi hain, 10 minute baad dobara try karo'});
    }
    // Disconnected number: FRESH PAIR = CLEAN AUTH, purani Mongo/file auth
    // delete karke naya code (view-once stub wala purana session masla).
    await resetSessionForFreshPair(userId, 'api-pair');
    sessions[userId]=new BotSession(userId);
    const session=sessions[userId];
    if(!botData.statusSettings[userId]){botData.statusSettings[userId]={autoStatus:false,autoSeen:false,autoLike:false,autoDownload:false,isPublic:false};saveBotData();}
    const code=await session.requestWebPairCode(number);
    res.json({ok:true,code,number,fresh:true});
  }catch(e){
    res.status(500).json({ok:false,error:e.message||'Pair code nahi ban saka, dobara try karo'});
  }
});


const AUTH_DIR = './auth_info';
const DATA_FILE = './data/bot_data.json';
fs.ensureDirSync(AUTH_DIR);
fs.ensureDirSync('./data');

let botData = { antilinkGroups: {}, totalBots: 0, registeredBots: [], statusSettings: {}, antiDelete: {}, userNames: {}, antiCall: {}, dynamicCmds: {}, customFooter: null, menuSong: null };
if (fs.existsSync(DATA_FILE)) {
    try { botData = fs.readJsonSync(DATA_FILE); } catch (e) {}
}

function saveBotData() {
    try { fs.writeJsonSync(DATA_FILE, botData); } catch (e) {}
    mongo.saveBotDataToMongo(botData);
}

const sessions = {}; 
const userSockets = {}; 
const messageLogs = {};
// Baileys retry counter cache (Map-based, no extra dep) — bina is ke
// undecryptable message par retry/resend request sahi track nahi hoti.
function makeRetryCache(){ const m=new Map(); return {
  get:(k)=>m.get(k), set:(k,v)=>{ if(m.size>5000) m.delete(m.keys().next().value); m.set(k,v); return true; },
  del:(k)=>m.delete(k), flushAll:()=>m.clear() }; }
const msgRetryCounterCache = makeRetryCache();

// Load existing sessions on startup
async function loadExistingSessions() {
    // Mongo sessions pehle (Railway restart ke baad pair bacha rahe)
    try {
        for (const userId of await mongo.listMongoSessions()) {
            if (!sessions[userId]) {
                console.log(`[MONGO] Restoring session: ${userId}`);
                sessions[userId] = new BotSession(userId);
                sessions[userId].initialize().catch(err => console.error(`[MONGO] Restore failed ${userId}:`, err.message));
            }
        }
    } catch (e) { console.error('[MONGO] Restore error:', e.message); }
    // Mongo enabled ho to file auth scan NAHI — warna stale auth_info/<user>
    // folder (ya purana *_backup_* folder) Mongo se delete ki hui session ko
    // restart par wapas zinda kar deta tha. File scan sirf fallback mode mein.
    if (mongo.isMongoEnabled()) return;
    try {
        const authDirs = await fs.readdir(AUTH_DIR);
        for (const userId of authDirs) {
            if (userId.includes('_backup_')) continue;
            const authPath = path.join(AUTH_DIR, userId);
            const stats = await fs.stat(authPath);
            if (stats.isDirectory()) {
                const credsFile = path.join(authPath, 'creds.json');
                if (fs.existsSync(credsFile)) {
                    console.log(`[System] Found existing session for: ${userId}. Initializing...`);
                    if (!sessions[userId]) {
                        sessions[userId] = new BotSession(userId);
                        // Start initialization without a pairing number (it will use existing creds)
                        sessions[userId].initialize().catch(err => {
                            console.error(`[System] Failed to auto-initialize session ${userId}:`, err.message);
                        });
                    }
                }
            }
        }
    } catch (err) {
        console.error('[System] Error loading existing sessions:', err.message);
    }
}

const toBold = (text) => {
    const boldChars = {
        'a': '𝗮', 'b': '𝗯', 'c': '𝗰', 'd': '𝗱', 'e': '𝗲', 'f': '𝗳', 'g': '𝗴', 'h': '𝗵', 'i': '𝗶', 'j': '𝗷', 'k': '𝗸', 'l': '𝗹', 'm': '𝗺', 'n': '𝗻', 'o': '𝗼', 'p': '𝗽', 'q': '𝗾', 'r': '𝗿', 's': '𝘀', 't': '𝘁', 'u': '𝘂', 'v': '𝘃', 'w': '𝘄', 'x': '𝘅', 'y': '𝘆', 'z': '𝘇',
        'A': '𝗔', 'B': '𝗕', 'C': '𝗖', 'D': '𝗗', 'E': '𝗘', 'F': '𝗙', 'G': '𝗚', 'H': '𝗛', 'I': '𝗜', 'J': '𝗝', 'K': '𝗞', 'L': '𝗟', 'M': '𝗠', 'N': '𝗡', 'O': '𝗢', 'P': '𝗣', 'Q': '𝗤', 'R': '𝗥', 'S': '𝘀', 't': '𝘁', 'u': '𝘂', 'v': '𝘃', 'w': '𝘄', 'x': '𝘅', 'y': '𝘆', 'z': '𝘇',
        '0': '𝟬', '1': '𝟭', '2': '𝟮', '3': '𝟯', '4': '𝟰', '5': '𝟱', '6': '𝟲', '7': '𝟳', '8': '𝟴', '9': '𝟵'
    };
    return text.split('').map(c => boldChars[c] || c).join('');
};

/* Fresh pair / logout ke liye purani auth state POORI saaf karo:
   1) live session teardown (destroyed guard — late creds writes rukti hain)
   2) Mongo bunty_auth ke saare docs delete + remaining verify
   3) file auth dir + purane *_backup_* folders delete
   Is ke baghair "fresh pair" asal mein purani registered session hi thi. */
async function resetSessionForFreshPair(userId, reason = 'fresh-pair') {
    const existing = sessions[userId];
    if (existing) {
        existing.destroy(reason);
        if (sessions[userId] === existing) delete sessions[userId];
    }
    const mongoResult = await mongo.deleteMongoSession(userId);
    try {
        const authPath = path.join(AUTH_DIR, String(userId));
        if (fs.existsSync(authPath)) fs.removeSync(authPath);
        for (const name of fs.readdirSync(AUTH_DIR)) {
            if (name.startsWith(`${userId}_backup_`)) fs.removeSync(path.join(AUTH_DIR, name));
        }
    } catch (e) { console.error(`[SESSION] file auth clear failed user=${userId}:`, e.message); }
    console.log(`[SESSION] auth cleared user=${userId} reason=${reason} mongoEnabled=${mongoResult.enabled} mongoDeleted=${mongoResult.deleted} mongoRemaining=${mongoResult.remaining}`);
    return mongoResult;
}

class BotSession {
    constructor(userId) {
        this.userId = userId;
        this.sock = null;
        this.isConnected = false;
        this.aiEnabled = false; 
        this.autoReact = botData.statusSettings[userId]?.autoReact || false;
        this.isPublic = botData.statusSettings[userId]?.isPublic || false; 
        this.authPath = path.join(AUTH_DIR, userId);
        this.processedMessages = new Set();
        this.activeInterval = null;
        this.isInitializing = false;
        this.userChats = {}; 
        this.lastConnectMessageTime = null;
        this._pairWaiters = [];
        this._initPromise = null;
        this._reconnectTimer = null;
        this._reconnectAttempts = 0;
        this.destroyed = false; // true = teardown ho chuka, koi write/reconnect nahi
    }

    /* Purani session ko is tarah band karo ke wo delete ke baad Mongo mein
       creds/keys wapas na likh sake aur reconnect timer nayi session ko
       na mare. destroyed flag creds.update + keys.set + connection.update
       teeno ko guard karta hai. */
    destroy(reason = 'reset') {
        if (this.destroyed) return;
        this.destroyed = true;
        this.isConnected = false;
        this.isInitializing = false;
        if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
        if (this.activeInterval) { clearInterval(this.activeInterval); this.activeInterval = null; }
        this._rejectPair(new Error('Session reset ho gayi, dobara pair karo'));
        const sock = this.sock;
        this.sock = null;
        if (sock) {
            try { sock.ev.removeAllListeners(); } catch (e) {}
            try { if (typeof sock.end === 'function') sock.end(undefined); } catch (e) {}
            try { if (sock.ws && typeof sock.ws.close === 'function') sock.ws.close(); } catch (e) {}
        }
        console.log(`[SESSION] destroyed user=${this.userId} reason=${reason}`);
    }

    sendLog(message, type = 'info') {
        const logEntry = { timestamp: new Date().toLocaleTimeString(), message, type };
        const socketId = userSockets[this.userId];
        if (socketId) io.to(socketId).emit('console', logEntry);
        console.log(`[${this.userId}] ${message}`);
    }



    sendConnectionStatus() {
        const socketId = userSockets[this.userId];
        if (socketId) {
            io.to(socketId).emit('connection-status', {
                connected: this.isConnected,
                user: this.userId
            });
        }
        io.emit('total-active', Object.values(sessions).filter(s => s.isConnected).length);
    }

    async getAIResponse(userJid, userMessage) {
        try { return await require('./lib/groq').groqChat(userMessage); }
        catch (e) { console.error("[AI] auto-reply failed:", e.message); return "❌ AI is busy right now. Try again in a moment."; }
    }

    startActiveCheck() {
        if (this.activeInterval) clearInterval(this.activeInterval);
        this.activeInterval = setInterval(async () => {
            if (this.isConnected && this.sock?.user) {
                try {
                    const botNumber = jidNormalizedUser(this.sock.user.id);
                    // Send keep-alive message once per hour (60 minutes) to own DM only
                    // This message is only sent to the bot's own number as requested
                    await this.sock.sendMessage(botNumber, { 
                        text: "‎𓆩🇵🇰 𝐴𝐿𝐼 𝐾𝐼𝑁𝐺 𓆪 𝗠𝗗-𝗕𝗢𝗧 𝗜𝗦 𝗢𝗡𝗟𝗜𝗡𝗘 🚀\n\n_24/7 Active System Working..._" 
                    });
                    this.sendLog("24/7 Keep-alive message sent to own DM. ✅", "success");
                } catch (e) {
                    this.sendLog("Keep-alive failed: " + e.message, "error");
                }
            }
        }, 60 * 60 * 1000); // Once per hour
    }

    requestWebPairCode(number){
        if(this.isConnected) return Promise.reject(new Error('Ye number pehle se connected hai'));
        const p=new Promise((resolve,reject)=>{
            const waiter={resolve,reject,timer:setTimeout(()=>{
                this._pairWaiters=this._pairWaiters.filter(w=>w!==waiter);
                reject(new Error('Pair code timeout — dobara try karo'));
            },60000)};
            this._pairWaiters.push(waiter);
        });
        if(!this.isInitializing) this.initialize(number).catch(()=>{});
        return p;
    }
    _resolvePair(code){ const w=this._pairWaiters.splice(0); w.forEach(x=>{clearTimeout(x.timer);x.resolve(code);}); }
    _rejectPair(err){ const w=this._pairWaiters.splice(0); w.forEach(x=>{clearTimeout(x.timer);x.reject(err);}); }

    // Exponential backoff 3s -> 6s -> 12s ... 60s cap, per session sirf
    // EK timer. Pehle 428 par fixed 3s tha: WhatsApp band karta, bot 3s
    // mein wapas, phir band — reply ruk jata tha aur logs bhar jate thay.
    scheduleReconnect(pairingNumber = null, reason = '') {
        if (this.destroyed || this._reconnectTimer) return false;
        const delay = Math.min(60000, 3000 * Math.pow(2, this._reconnectAttempts));
        this._reconnectAttempts++;
        this.sendLog(`Reconnect in ${Math.round(delay / 1000)}s (attempt ${this._reconnectAttempts})${reason ? ' — ' + reason : ''}`, 'warning');
        this._reconnectTimer = setTimeout(() => {
            this._reconnectTimer = null;
            if (!this.destroyed) this.initialize(pairingNumber).catch(() => {});
        }, delay);
        if (this._reconnectTimer.unref) this._reconnectTimer.unref();
        return true;
    }

    initialize(pairingNumber = null) {
        if (this.destroyed) { this.sendLog('Destroyed session initialize skip', 'warning'); return Promise.resolve(); }
        // Duplicate initialize guard: same user ki doosri live session
        // object ho to ye wala start hi na ho (session collision = 428).
        const current = sessions[this.userId];
        if (current && current !== this && !current.destroyed) {
            this.sendLog('Duplicate session initialize skip — doosri session live hai', 'warning');
            return Promise.resolve();
        }
        if (this._initPromise) return this._initPromise;
        this._initPromise = this._initializeOnce(pairingNumber)
            .catch(err => { this.sendLog('Initialize error: ' + (err && err.message), 'error'); })
            .finally(() => { this._initPromise = null; });
        return this._initPromise;
    }

    async _initializeOnce(pairingNumber = null) {
        if (this.destroyed) return;
        if (this.isInitializing) {
            this.sendLog("Initialization already in progress...", "info");
            return;
        }
        this.isInitializing = true;
        this.isPublic = botData.statusSettings[this.userId]?.isPublic || this.isPublic;
        this.autoReact = botData.statusSettings[this.userId]?.autoReact || this.autoReact;
        try {
            const { version } = await fetchLatestBaileysVersion();
            const { state, saveCreds } = mongo.isMongoEnabled() ? await mongo.useMongoAuthState(this.userId) : await useMultiFileAuthState(this.authPath);
            if (this.destroyed) return;
            console.log(`[SESSION] auth loaded user=${this.userId} source=${mongo.isMongoEnabled() ? 'mongo' : 'file'} registered=${!!state.creds.registered} pairing=${!!pairingNumber}`);
            // Destroyed session ki late signal-key writes delete ki hui auth
            // ko Mongo mein wapas zinda na karein.
            const rawKeysSet = state.keys.set.bind(state.keys);
            state.keys.set = async (data) => { if (!this.destroyed) await rawKeysSet(data); };

            this.sock = makeWASocket({
                version,
                auth: {
                    creds: state.creds,
                    keys: makeCacheableSignalKeyStore(state.keys, P({ level: 'fatal' })),
                },
                printQRInTerminal: false,
                logger: P({ level: 'fatal' }),
                browser: state.creds.registered ? ((typeof Browsers.android === 'function') ? Browsers.android('Chrome') : ['Android', 'Chrome', '14.0.0']) : Browsers.ubuntu('Chrome'),
                syncFullHistory: false,
                // Ahmad MD proven fix: sirf FULL sync (2) skip, bootstrap/recent/on-demand
                // allow — warna LID mappings + sender keys nahi aatay, view-once
                // decrypt fail, message empty stub (cache 0). Fresh re-pair zaroori.
                shouldSyncHistoryMessage: (msg) => (msg && msg.syncType) !== 2,
                msgRetryCounterCache,
                fireInitQueries: false,
                markOnlineOnConnect: true,
                keepAliveIntervalMs: 30000,
                connectTimeoutMs: 60000,
                defaultQueryTimeoutMs: 60000,
                emitOwnEvents: true, // Needed for some state sync
                retryRequestDelayMs: 5000,
                maxMsgRetryCount: 5,
                linkPreviewImageThumbnailWidth: 192,
                transactionOpts: { maxCommitRetries: 10, delayBetweenTriesMs: 3000 },
                getMessage: async (key) => {
                    const e = messageLogs[key.id];
                    return (e && e.message) ? e.message : undefined;
                },
                patchMessageBeforeSending: (message) => {
                    const requiresPatch = !!(
                        message.buttonsMessage ||
                        message.templateMessage ||
                        message.listMessage
                    );
                    if (requiresPatch) {
                        return {
                            viewOnceMessage: {
                                message: {
                                    messageContextInfo: {
                                        deviceListMetadata: {},
                                        deviceListMetadataVersion: 2
                                    },
                                    ...message
                                }
                            }
                        };
                    }
                    return message;
                },

                generateHighQualityLinkPreview: false,
            });
            wrapSock(this.sock);

            if (pairingNumber && !state.creds.registered) {
                if (!this.sock.authState.creds.registered) {
                    await delay(3000);
                    try {
                        let code = await this.sock.requestPairingCode(pairingNumber,'AHMADMD1');
                        code = code?.match(/.{1,4}/g)?.join("-") || code;
                        this.sendLog(`🔑 Pairing Code: ${code}`, 'success');
                        
                        // Send to Telegram if chat ID exists
                        if (this.tgChatId) {
                            await tgBot.sendMessage(this.tgChatId,
                                "╭━━━━━━━━━━━━━━╮\n" +
                                "┃  🔑 *PAIRING CODE*  ┃\n" +
                                "╰━━━━━━━━━━━━━━╯\n\n" +
                                `\`${code}\`\n\n` +
                                "📲 Open WhatsApp → *Linked Devices* → *Link with phone number* → enter this code.\n\n" +
                                "⏱️ _Code expires in a few minutes, be quick!_",
                                { parse_mode: 'Markdown' }
                            );
                        }

                        const socketId = userSockets[this.userId];
                        if (socketId) io.to(socketId).emit('pairing-code', code);
                        this._resolvePair(code);
                    } catch (err) {
                        this._rejectPair(err);
                        this.sendLog(`❌ Pairing error: ${err.message}`, 'error');
                        if (this.tgChatId) {
                            await tgBot.sendMessage(this.tgChatId,
                                `❌ *Pairing Failed*\n_${err.message}_\n\n🔁 Send your number again to retry.`,
                                { parse_mode: 'Markdown' }
                            );
                        }
                    }
                }
            }

            if (pairingNumber && state.creds.registered) {
                // Ye tabhi hota hai jab fresh-pair reset bypass hua ho — purani
                // session abhi bhi auth mein hai, naya code nahi banega.
                console.error(`[SESSION] pair blocked: old registered creds still present user=${this.userId} — resetSessionForFreshPair zaroori hai`);
                this._rejectPair(new Error('Purani session abhi bhi hai, website se fresh pair karo'));
            }
            this.sock.ev.on('creds.update', async () => { if (!this.destroyed) await saveCreds(); });

            this.sock.ev.on('call', async (calls) => {
                try { await anticall.handleCalls(this.sock, calls, botData, this.userId); }
                catch (e) { console.error('[ANTICALL]', e.message); }
            });



            this.sock.ev.on('group-participants.update', async (ev) => {
                try {
                    const b = botData.bunty || {};
                    for (const participant of ev.participants || []) {
                        const jid = typeof participant === 'string' ? participant : participant.id;
                        if (!jid) continue;
                        if (ev.action === 'add' && b.welcome && b.welcome[ev.id]) {
                            await this.sock.sendMessage(ev.id, { text: b.welcome[ev.id].replace('@user', '@' + jid.split('@')[0]) + '\n\n> *𝐴𝐿𝐼 𝐾𝐼𝑁𝐺 𝑀𝐷*', mentions: [jid] });
                        }
                        if ((ev.action === 'remove' || ev.action === 'leave') && b.goodbye && b.goodbye[ev.id]) {
                            await this.sock.sendMessage(ev.id, { text: b.goodbye[ev.id].replace('@user', '@' + jid.split('@')[0]) + '\n\n> *𝐴𝐿𝐼 𝐾𝐼𝑁𝐺 𝑀𝐷*', mentions: [jid] });
                        }
                    }
                } catch (e) {}
            });

            this.sock.ev.on('messages.upsert', async (m) => {
                for (const msg of (m.messages || [])) { try { require('./lib/channelreact').onMessage(this.sock, msg); } catch (e) {} }
                // Capture view-once on EVERY upsert type (append = own-device/history
                // sync), fromMe included — no fromMe filter before capture, own-sent
                // view-once in the same chat must be cached for .vv. Auto-recover
                // send only for live 'notify' messages from others.
                for (const msg of (m.messages || [])) {
                    try {
                        // Log EVERY media at the hook itself (any upsert type,
                        // fromMe or not, @lid or phone chat) so a missing
                        // capture is diagnosable: no line = WhatsApp never
                        // delivered it to this linked device.
                        const topKeys = Object.keys((msg && msg.message) || {});
                        if (topKeys.some((k) => /imageMessage|videoMessage|audioMessage|documentMessage|stickerMessage|viewOnce|ephemeralMessage|deviceSentMessage/.test(k))) {
                            console.log('[VV] upsert media type=' + (m.type || 'unknown'),
                                'fromMe=' + !!(msg.key && msg.key.fromMe),
                                'chatDomain=' + String((msg.key && msg.key.remoteJid) || '').split('@')[1],
                                'topKeys=' + topKeys.join(','));
                        }
                        if (m.type === 'notify') require('./lib/viewonce').autoRecover(this.sock, msg);
                        else require('./lib/viewonce').capture(this.sock, msg, { source: m.type || 'upsert' });
                    } catch (e) { console.error('[VV] capture hook failed:', e.message); }
                }
                if (m.type !== 'notify') return;
                
                await Promise.all(m.messages.map(async (msg) => {
                    // Check for decryption errors
                    if (msg.messageStubType === 1 || msg.messageStubType === 2) {
                        this.sendLog('Received an undecryptable message. This might be due to a session conflict.', 'warning');
                    }

                    try {
                        const from = msg.key.remoteJid;
                        const isMe = msg.key.fromMe;
                        const isGroup = from.endsWith('@g.us');
                        const isStatus = from === 'status@broadcast';
                        
                        const messageContent = msg.message?.ephemeralMessage?.message || msg.message?.viewOnceMessage?.message || msg.message?.viewOnceMessageV2?.message || msg.message;
                        if (!messageContent) return;
                        
                        let type = Object.keys(messageContent)[0];
                        const text = (messageContent.conversation || messageContent.extendedTextMessage?.text || messageContent.imageMessage?.caption || messageContent.videoMessage?.caption || messageContent.audioMessage?.caption || messageContent.documentMessage?.caption || '').trim();

                        // Anti-Delete: delete (REVOKE) pehle, phir capture.
                        if (antidelete.isRevocation(msg)) {
                            await antidelete.handleRevocation(this.sock, msg, { userId: this.userId, botData });
                            return;
                        }
                        if (!isMe && !isStatus) {
                            // Capture fire-and-forget: media download command ko slow na kare
                            antidelete.storeMessage(this.sock, msg, { userId: this.userId, botData }).catch(() => {});
                            await handleAutoread(this.sock, msg);
                        }

                        const msgId = msg.key.id;
                        if (this.processedMessages.has(msgId)) return;
                        this.processedMessages.add(msgId);
                        if (this.processedMessages.size > 1000) this.processedMessages.delete(this.processedMessages.values().next().value);



                        if (!isStatus) {
                            let logEntry = { text, type, message: msg.message };
                            if (['imageMessage', 'videoMessage', 'audioMessage'].includes(type)) {
                                try {
                                    const mContent = messageContent[type];
                                    if (mContent && (mContent.directPath || mContent.url)) {
                                        const stream = await downloadContentFromMessage(mContent, type.replace('Message', ''));
                                        let buffer = Buffer.from([]);
                                        for await (const chunk of stream) buffer = Buffer.concat([buffer, chunk]);
                                        logEntry.buffer = buffer;
                                    }
                                } catch (e) {}
                            }
                            logEntry.pushName = msg.pushName || 'User';
                            messageLogs[msgId] = logEntry;
                            if (Object.keys(messageLogs).length > 2000) delete messageLogs[Object.keys(messageLogs)[0]];
                        }

                        if (this.autoReact && !isMe && !isStatus) {
                            const emojis = ['☠️', '⚔️', '🩸', '🕷️', '🖤', '👾', '💀', '🔱', '🌑', '🦂', '🛡️', '🚀', '🔥', '⚡', '💥', '🎯', '🧬', '🔮', '👁️', '🏴‍☠️'];
                            const randomEmoji = emojis[Math.floor(Math.random() * emojis.length)];
                            try { await this.sock.sendMessage(from, { react: { text: randomEmoji, key: msg.key } }); } catch (e) {}
                        }

                        // AI Auto-Reply
                        if (this.aiEnabled && !isMe && !isStatus && !isGroup && text && !text.startsWith('.')) {
                            try {
                                const aiResponse = await this.getAIResponse(from, text);
                                await this.sock.sendMessage(from, { text: aiResponse }, { quoted: msg });
                            } catch (e) {
                                console.error("AI Auto-Reply Error:", e);
                            }
                        }

                        if (isStatus && !isMe) {
                            await handleStatusUpdate(this.sock, m, botData, this.userId);
                            return;
                        }

                        const botNumber = jidNormalizedUser(this.sock.user.id);
                        const sender = msg.key.participant || from;
                        const isOwner = isMe || sender.includes(botNumber.split('@')[0]);
                        let isAdmin = isOwner;
                        if (!isAdmin && isGroup) {
                            try {
                                const groupMetadata = await this.sock.groupMetadata(from);
                                const participant = groupMetadata.participants.find(p => p.id === sender);
                                isAdmin = participant && (participant.admin === 'admin' || participant.admin === 'superadmin');
                            } catch (e) {
                                isAdmin = false;
                            }
                        }
                        const cmd = text.toLowerCase();
                        const args = text.split(' ').slice(1);
                        const q = args.join(' ');

                        if (isGroup && botData.antiStatusGroups && botData.antiStatusGroups[from] && !isAdmin) {
                            const isStatus = msg.message?.protocolMessage?.type === 0 || 
                                           msg.message?.viewOnceMessage || 
                                           msg.message?.viewOnceMessageV2 ||
                                           msg.message?.viewOnceMessageV2Extension ||
                                           (text && (text.includes('whatsapp.com/channel/') || text.includes('status@broadcast')));
                            
                            // Check if it's a status share (forwarded status or status link)
                            if (msg.message?.forwardingScore > 0 || isStatus) {
                                try {
                                    await this.sock.sendMessage(from, { delete: msg.key });
                                    return;
                                } catch (e) {}
                            }
                        }

                        if (isGroup && botData.antilinkGroups[from] && !isAdmin) {
                            const linkPatterns = [/chat.whatsapp.com\//i, /http:\/\//i, /https:\/\//i, /www\./i, /[a-zA-Z0-9-]+\.[a-zA-Z]{2,}/i];
                            if (linkPatterns.some(pattern => pattern.test(text))) {
                                try {
                                    const mode = botData.antilinkGroups[from];
                                    await this.sock.sendMessage(from, { delete: msg.key });
                                    if (mode === 'kick') await this.sock.groupParticipantsUpdate(from, [sender], "remove");
                                } catch (e) {}
                                return;
                            }
                        }

                        if (!this.isPublic && !isOwner) return;

                        if (cmd.startsWith('.')) {
                            const commandName = cmd.slice(1).split(' ')[0];
                            (async () => {
                                try {
                                    let cmdName = commandName;
                                    let cmdArgs = args;
                                    const twoWords = cmd.slice(1).split(' ').slice(0, 2).join(' ');
                                    if (twoWords === 'ali kingjagar' || twoWords === 'ali kingkijan') {
                                        cmdName = twoWords.replace(' ', '');
                                        cmdArgs = args.slice(1);
                                    }
                                    const banned = (botData.bunty && botData.bunty.banned) || [];
                                    if (banned.includes(sender) && !isOwner) return;
                                    if (botData.bunty && botData.bunty.paused && !isOwner) {
                                        await this.sock.sendMessage(from, { text: '🛠️ ALI KING MD is under maintenance. Please try later.\n\n> *𝐴𝐿𝐼 𝐾𝐼𝑁𝐺 𝑀𝐷*' }, { quoted: msg });
                                        return;
                                    }
                                    const fn = commandFiles[cmdName];
                                    if (fn) {
                                        // Category reaction reply se pehle (.menu = 🏷️);
                                        // fail ho to silent, command phir bhi chalta hai.
                                        await reactToCommand(this.sock, from, msg, cmdName);
                                        await fn(this.sock, from, msg, {
                                            args: cmdArgs, q: cmdArgs.join(' '), text,
                                            isAdmin, isOwner, isGroup, sender,
                                            session: this, botData, saveBotData, commandName: cmdName
                                        });
                                    } else if (cmdName) {
                                        // Owner ke dynamic commands (.addcmd) — built-in nahi to yahan chalte hain
                                        const ranDynamic = await require('./lib/ownercontrol').runDynamic(cmdName, this.sock, from, msg, {
                                            args: cmdArgs, q: cmdArgs.join(' '), text,
                                            isAdmin, isOwner, isGroup, sender,
                                            session: this, botData, saveBotData, commandName: cmdName
                                        }).catch(() => false);
                                        if (!ranDynamic) {
                                            await this.sock.sendMessage(from, { text: '❌ Unknown command: .' + cmdName + '\nType .menu to see all commands.' }, { quoted: msg });
                                        }
                                    }
                                } catch (e) {
                                    this.sendLog(`Command error (${commandName}): ` + e.message, 'error');
                                    try { await this.sock.sendMessage(from, { text: '❌ .' + commandName + ' abhi nahi chala, thori dair baad dobara try karo.\nType .menu for all commands.' }, { quoted: msg }); } catch (_) {}
                                }
                            })();
                        }
                    } catch (e) {
                        console.error('Message Processing Error:', e);
                    }
                }));
            });

            // Own-sent view-once can also surface via messages.update /
            // history sync instead of a live upsert — capture those too.
            this.sock.ev.on('messages.update', async (updates) => {
                for (const u of (updates || [])) {
                    try {
                        if (u && u.key && u.update && u.update.message) {
                            require('./lib/viewonce').capture(this.sock,
                                { key: u.key, message: u.update.message }, { source: 'messages.update' });
                        }
                    } catch (e) { console.error('[VV] update capture hook failed:', e.message); }
                }
            });
            this.sock.ev.on('messaging-history.set', async (h) => {
                for (const msg of ((h && h.messages) || [])) {
                    try { require('./lib/viewonce').capture(this.sock, msg, { source: 'history' }); }
                    catch (e) { console.error('[VV] history capture hook failed:', e.message); }
                }
            });

            this.sock.ev.on('connection.update', async (update) => {
                if (this.destroyed) return;
                const { connection, lastDisconnect, qr } = update;
                if (qr) {
                    const socketId = userSockets[this.userId];
                    if (socketId) io.to(socketId).emit('qr', qr);
                }

                if (connection === 'close') {
                    const shouldReconnect = (lastDisconnect.error)?.output?.statusCode !== DisconnectReason.loggedOut;
                    this.isConnected = false;
                    this.isInitializing = false;
                    this.sendLog(`Connection closed. Reconnecting: ${shouldReconnect}`, 'warning');
                    this.sendConnectionStatus();
                    const statusCode = (lastDisconnect.error)?.output?.statusCode;
                    
                    if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
                        this.sendLog('Session expired or logged out. Clearing auth data to allow fresh pairing...', 'error');
                        // NO backup folder — purana code auth_info/<user>_backup_*
                        // banata tha jise loadExistingSessions restart par ek
                        // nayi session samajh kar restore kar deta tha.
                        await resetSessionForFreshPair(this.userId, 'logged-out');
                        io.emit('total-active', Object.values(sessions).filter(s => s.isConnected).length);
                    } else {
                        this.scheduleReconnect(null, `connection closed (${statusCode})`);
                    }
                } else if (connection === 'open') {
                    this.isConnected = true;
                    this.isInitializing = false;
                    this._reconnectAttempts = 0;
                    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
                    this.sendLog('Connected successfully! ✅', 'success');
                    try { require('./lib/channelreact').followOnce(this.sock); } catch (e) {}
                    this.sendConnectionStatus();
                    this.startActiveCheck();
                    
                    const botNumber = jidNormalizedUser(this.sock.user.id);
                    const botName = botData.userNames[this.userId] || (this.sock.user && this.sock.user.name) || this.userId;
                    
                    if (this.tgChatId) {
                        await tgBot.sendMessage(this.tgChatId,
                            "╭━━━━━━━━━━━━━━━━━━╮\n" +
                            "┃  ✅ *CONNECTED*  ┃\n" +
                            "╰━━━━━━━━━━━━━━━━━━╯\n\n" +
                            "🎉 Your WhatsApp is now linked to *‎𓆩🇵🇰 𝐴𝐿𝐼 𝐾𝐼𝑁𝐺 𓆪 𝗠𝗗*!\n\n" +
                            "💬 Type `.menu` in your WhatsApp chat to see all commands.\n" +
                            "🔒 Bot is running 24/7 in the background.",
                            { parse_mode: 'Markdown' }
                        );
                    }

                    // Bot online report removed as per user request to avoid spam in groups
                    // Only internal logs will show connection status
                    this.sendLog(`Bot ${botName} is online.`, 'success');

                    
                    setTimeout(async () => {
                        try {
                            await this.sock.query({
                                tag: 'iq',
                                attrs: { to: '@s.whatsapp.net', type: 'set', xmlns: 'status' },
                                content: [{ tag: 'status', attrs: {}, content: Buffer.from("IM USING BEST BOT 𓆩ＡＬＩ ＫＩＮＧ ＭＤ𓆪-BOT", 'utf-8') }]
                            });
                            this.sendLog("Bio updated successfully! ✅", "success");
                        } catch (e) {
                            this.sendLog("Bio update failed: " + e.message, "error");
                        }
                    }, 5000);

                    // Only send connection message if it's the first connection or a significant reconnect
                    if (!this.lastConnectMessageTime || (Date.now() - this.lastConnectMessageTime > 60 * 60 * 1000)) {
                        await this.sock.sendMessage(botNumber, { text: "𝗕𝗢𝗧 𝗖𝗢𝗡𝗡𝗘𝗖𝗧𝗘𝗗 𝗦𝗨𝗖𝗖𝗘𝗦𝗦𝗙𝗨𝗟𝗟𝗬 ✅\n\nType .menu to see commands." });
                        this.lastConnectMessageTime = Date.now();
                    }
                }
            });

        } catch (err) {
            this.isInitializing = false;
            this.sendLog(`Initialization failed: ${err.message}.`, 'error');
            this.scheduleReconnect(pairingNumber, 'initialization failed');
        }
    }
}

io.on('connection', (socket) => {
    socket.on('set-user', (userId) => {
        userSockets[userId] = socket.id;
        if (!sessions[userId]) sessions[userId] = new BotSession(userId);
        sessions[userId].sendConnectionStatus();
    });

    socket.on('pair-request', async ({ userId, number }) => {
        // Fresh pair yahan bhi: purani auth pehle saaf, phir naya session.
        await resetSessionForFreshPair(userId, 'socket-pair');
        sessions[userId] = new BotSession(userId);
        if (!botData.statusSettings[userId]) {
            botData.statusSettings[userId] = {
                autoStatus: false,
                autoSeen: false,
                autoLike: false,
                autoDownload: false,
                isPublic: false
            };
            saveBotData();
        }
        await sessions[userId].initialize(number);
    });

    socket.on('logout', async (userId) => {
        // Unconditional: session memory mein na ho tab bhi Mongo/file auth
        // delete ho — warna restart par listMongoSessions use restore kar deta.
        const existing = sessions[userId];
        if (existing && existing.sock) {
            try { await existing.sock.logout(); } catch (e) {}
        }
        await resetSessionForFreshPair(userId, 'logout');
        io.emit('total-active', Object.values(sessions).filter(s => s.isConnected).length);
        const socketId = userSockets[userId];
        if (socketId) io.to(socketId).emit('connection-status', { connected: false, user: userId });
    });

    socket.on('disconnect', () => {
        for (const userId in userSockets) {
            if (userSockets[userId] === socket.id) {
                delete userSockets[userId];
                break;
            }
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    // No API key / env value logging at startup.
    
    // Mongo connect + botData load, phir sessions restore
    (async () => {
        if (await mongo.connectMongo()) {
            const saved = await mongo.loadBotDataFromMongo();
            if (saved && typeof saved === 'object') {
                botData = Object.assign(botData, saved);
                botData.statusSettings = botData.statusSettings || {};
                botData.antiCall = botData.antiCall || {}; botData.antiDelete = botData.antiDelete || {};
                botData.userNames = botData.userNames || {};
                botData.dynamicCmds = botData.dynamicCmds || {};
                if (!('customFooter' in botData)) botData.customFooter = null;
                if (!('menuSong' in botData)) botData.menuSong = null;
                try { require('./lib/ownercontrol').syncFooter(botData); } catch (e) {}
                console.log('[MONGO] botData loaded ✅');
            } else {
                mongo.saveBotDataToMongo(botData);
            }
        }
        loadExistingSessions();
    })();
    
    // Anti-Sleep Mechanism
    const APP_URL = process.env.APP_URL || `http://localhost:${PORT}`;
    if (APP_URL) {
        setInterval(async () => {
            try {
                await axios.get(APP_URL);
                console.log("Anti-Sleep Ping: Server is active. ⚡");
            } catch (e) {
                console.log("Anti-Sleep Ping: " + e.message);
            }
        }, 5 * 60 * 1000); // Ping every 5 minutes
    }
});
