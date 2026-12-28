module.exports = (sock, from, msg, ctx) => require('../lib/handler')('chstatforward', sock, from, msg, ctx);
