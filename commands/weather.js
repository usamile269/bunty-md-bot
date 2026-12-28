module.exports = (sock, from, msg, ctx) => require('../lib/handler')('weather', sock, from, msg, ctx);
