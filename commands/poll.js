module.exports = (sock, from, msg, ctx) => require('../lib/handler')('poll', sock, from, msg, ctx);
