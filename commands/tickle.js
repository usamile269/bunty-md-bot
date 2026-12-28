module.exports = (sock, from, msg, ctx) => require('../lib/handler')('tickle', sock, from, msg, ctx);
