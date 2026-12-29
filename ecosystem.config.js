module.exports = {
  apps : [{
    name: "𓆩ＡＬＩ ＫＩＮＧ ＭＤ𓆪",
    script: "./index.js",
    watch: false,
    autorestart: true,
    max_memory_restart: '2G',
    env: {
      NODE_ENV: "production",
    }
  }]
};
