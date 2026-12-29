'use strict';
/* BUNTY MD — MongoDB storage (sessions + botData), file fallback in index.js.
   Active only when MONGODB_URI is set. No URI is ever hardcoded/logged. */
const { BufferJSON, initAuthCreds, proto } = require('@whiskeysockets/baileys');

let client = null;
let authCol = null;
let dataCol = null;
let connecting = null;
let enabled = false;

const serialize = (v) => JSON.stringify(v, BufferJSON.replacer);
const deserialize = (s) => JSON.parse(s, BufferJSON.reviver);

async function connectMongo() {
  const uri = process.env.MONGODB_URI;
  if (!uri) return false;
  if (enabled) return true;
  if (connecting) return connecting;
  connecting = (async () => {
    try {
      const { MongoClient } = require('mongodb');
      client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000, connectTimeoutMS: 8000 });
      await client.connect();
      const db = client.db(process.env.MONGODB_DB || undefined);
      authCol = db.collection('bunty_auth');
      dataCol = db.collection('bunty_data');
      await authCol.createIndex({ userId: 1, key: 1 }, { unique: true }).catch(() => {});
      enabled = true;
      console.log('[MONGO] Connected — sessions + botData Mongo mein save honge ✅');
      return true;
    } catch (e) {
      console.error('[MONGO] Connect failed, file storage use hoga:', e.message);
      enabled = false; authCol = null; dataCol = null;
      try { if (client) await client.close(); } catch (_) {}
      client = null;
      return false;
    } finally { connecting = null; }
  })();
  return connecting;
}

const isMongoEnabled = () => enabled;

/* Baileys auth state backed by Mongo — same shape as useMultiFileAuthState */
async function useMongoAuthState(userId) {
  const read = async (key) => {
    try {
      const doc = await authCol.findOne({ userId, key });
      return doc && doc.data ? deserialize(doc.data) : null;
    } catch (e) { console.error('[MONGO] auth read failed:', e.message); return null; }
  };
  const write = async (key, value) => {
    try {
      if (value == null) { await authCol.deleteOne({ userId, key }); return; }
      await authCol.updateOne(
        { userId, key },
        { $set: { userId, key, data: serialize(value), updatedAt: new Date() } },
        { upsert: true }
      );
    } catch (e) { console.error('[MONGO] auth write failed:', e.message); }
  };

  const creds = (await read('creds')) || initAuthCreds();
  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const out = {};
          await Promise.all(ids.map(async (id) => {
            let value = await read(`${type}-${id}`);
            if (type === 'app-state-sync-key' && value) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            out[id] = value;
          }));
          return out;
        },
        set: async (data) => {
          const jobs = [];
          for (const type of Object.keys(data || {})) {
            for (const id of Object.keys(data[type] || {})) {
              jobs.push(write(`${type}-${id}`, data[type][id]));
            }
          }
          await Promise.all(jobs);
        }
      }
    },
    saveCreds: async () => write('creds', creds)
  };
}

async function listMongoSessions() {
  if (!enabled) return [];
  try {
    const docs = await authCol.find({ key: 'creds' }).project({ userId: 1, data: 1 }).toArray();
    return docs.filter(d => {
      try { const c = deserialize(d.data); return !!(c && (c.registered || c.me)); }
      catch (_) { return false; }
    }).map(d => d.userId);
  } catch (e) { console.error('[MONGO] list sessions failed:', e.message); return []; }
}

async function countMongoSessionDocs(userId) {
  if (!enabled) return -1;
  try { return await authCol.countDocuments({ userId }); }
  catch (e) { console.error('[MONGO] count session failed:', e.message); return -1; }
}

/* Delete EVERY auth doc (creds + all signal/app-state keys) for a user and
   verify nothing is left. Returns { enabled, deleted, remaining } so callers
   can log/prove the fresh-pair state instead of assuming. A leftover creds
   doc is exactly what made "fresh pair" silently restore the old session. */
async function deleteMongoSession(userId) {
  if (!enabled) {
    console.warn(`[MONGO] delete session skipped (Mongo not enabled) user=${userId}`);
    return { enabled: false, deleted: 0, remaining: -1 };
  }
  try {
    const r = await authCol.deleteMany({ userId });
    let remaining = await countMongoSessionDocs(userId);
    if (remaining > 0) { // one retry — a late creds.update write may have landed
      const r2 = await authCol.deleteMany({ userId });
      remaining = await countMongoSessionDocs(userId);
      return { enabled: true, deleted: (r.deletedCount || 0) + (r2.deletedCount || 0), remaining };
    }
    return { enabled: true, deleted: r.deletedCount || 0, remaining };
  } catch (e) {
    console.error('[MONGO] delete session failed:', e.message);
    return { enabled: true, deleted: 0, remaining: -1, error: e.message };
  }
}

async function loadBotDataFromMongo() {
  if (!enabled) return null;
  try {
    const doc = await dataCol.findOne({ _id: 'botData' });
    return doc && doc.data ? doc.data : null;
  } catch (e) { console.error('[MONGO] botData load failed:', e.message); return null; }
}

let saveTimer = null;
let pendingData = null;
function saveBotDataToMongo(botData) {
  if (!enabled) return;
  pendingData = botData;
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    const data = pendingData; pendingData = null;
    try {
      await dataCol.updateOne(
        { _id: 'botData' },
        { $set: { data: JSON.parse(JSON.stringify(data)), updatedAt: new Date() } },
        { upsert: true }
      );
    } catch (e) { console.error('[MONGO] botData save failed:', e.message); }
  }, 500);
  if (saveTimer.unref) saveTimer.unref();
}

/* test hook (mock only) */
function _setCollectionsForTest(auth, data) { authCol = auth; dataCol = data; enabled = !!(auth && data); }

module.exports = {
  connectMongo, isMongoEnabled, useMongoAuthState,
  listMongoSessions, deleteMongoSession, countMongoSessionDocs,
  loadBotDataFromMongo, saveBotDataToMongo,
  _setCollectionsForTest, _serialize: serialize, _deserialize: deserialize
};
