module.exports = (sock, from, msg, ctx) => require('../lib/handler')('pings', sock, from, msg, ctx);
