module.exports = (sock, from, msg, ctx) => require('../lib/handler')('sessions', sock, from, msg, ctx);
