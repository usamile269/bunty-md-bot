module.exports = (sock, from, msg, ctx) => require('../lib/handler')('ascii', sock, from, msg, ctx);
