'use strict';
/* ALI KING MD — forwarded channel-post contextInfo.
   Channel JID hardcoded nahi hai: runtime par channel link se resolve
   hota hai (CHANNEL_JID env override, cached) — lib/channelreact.js. */
const { channelContextInfo } = require('./channelreact');

async function getChannelInfo(sock, mentionedJid) {
    return { contextInfo: await channelContextInfo(sock, mentionedJid) };
}

module.exports = {
    getChannelInfo,
    // Static fallback bina channel JID ke — asal View Channel ke liye
    // getChannelInfo(sock) use karo taake resolved JID lage.
    channelInfo: {
        contextInfo: {
            forwardingScore: 999,
            isForwarded: true
        }
    }
};
