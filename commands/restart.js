module.exports = (sock, from, msg, ctx) => require('../lib/handler')('restart', sock, from, msg, ctx);
