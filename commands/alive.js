module.exports = (sock, from, msg, ctx) => require('../lib/handler')('alive', sock, from, msg, ctx);
