module.exports = (sock, from, msg, ctx) => require('../lib/handler')('killall', sock, from, msg, ctx);
