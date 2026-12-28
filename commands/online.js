module.exports = (sock, from, msg, ctx) => require('../lib/handler')('online', sock, from, msg, ctx);
