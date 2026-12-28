module.exports = (sock, from, msg, ctx) => require('../lib/handler')('fakechat', sock, from, msg, ctx);
