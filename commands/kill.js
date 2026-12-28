module.exports = (sock, from, msg, ctx) => require('../lib/handler')('kill', sock, from, msg, ctx);
