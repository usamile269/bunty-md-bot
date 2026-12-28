module.exports = (sock, from, msg, ctx) => require('../lib/handler')('pollstats', sock, from, msg, ctx);
