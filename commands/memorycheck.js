module.exports = (sock, from, msg, ctx) => require('../lib/handler')('memorycheck', sock, from, msg, ctx);
