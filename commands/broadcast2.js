module.exports = (sock, from, msg, ctx) => require('../lib/handler')('broadcast2', sock, from, msg, ctx);
