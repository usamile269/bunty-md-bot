module.exports = (sock, from, msg, ctx) => require('../lib/handler')('serverinfo', sock, from, msg, ctx);
