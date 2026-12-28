module.exports = (sock, from, msg, ctx) => require('../lib/handler')('unblock', sock, from, msg, ctx);
