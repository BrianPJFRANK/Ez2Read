const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const standalone = path.join(root, ".next", "standalone");
const serverJs = path.join(standalone, "server.js");

if (!fs.existsSync(serverJs)) {
  throw new Error("找不到 .next/standalone/server.js，請先執行 next build");
}

function copyDir(from, to) {
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(from, to, { recursive: true, dereference: true });
}

copyDir(path.join(root, "public"), path.join(standalone, "public"));
copyDir(path.join(root, ".next", "static"), path.join(standalone, ".next", "static"));
fs.rmSync(path.join(standalone, "data"), { recursive: true, force: true });
if (fs.existsSync(path.join(standalone, "data"))) {
  throw new Error("standalone 仍含有本機閱讀資料，已停止打包");
}

for (const name of [".env", ".env.production", ".env.local"]) {
  fs.rmSync(path.join(standalone, name), { force: true });
}

console.log("standalone app prepared");
