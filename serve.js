"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const files = new Map([
  ["/", "index.html"], ["/index.html", "index.html"],
  ...["console/style.css", "console/app.js", "model/artifacts.js", "model/runtime.js",
    "model/demo.js", "cluster/data/export/dashboard.json"].map(file => ["/" + file, file])
]);
const types = {".html":"text/html", ".css":"text/css", ".js":"text/javascript", ".json":"application/json"};
const server = http.createServer((req, res) => {
  const file = files.get(req.url.split("?")[0]);
  if (!file || !["GET","HEAD"].includes(req.method)) {
    res.writeHead(404); res.end(); return;
  }
  fs.readFile(path.join(__dirname, file), (err, body) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {"Content-Type":types[path.extname(file)]+"; charset=utf-8",
      "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"});
    res.end(req.method==="HEAD" ? undefined : body);
  });
});
const port = Number(process.env.FRAUDSHIELD_PORT || 8765);
const host = process.env.FRAUDSHIELD_HOST || "127.0.0.1";
server.on("error", err => { console.error("Démarrage impossible.", err.message); process.exitCode=1; });
server.listen(port,host,() => {
  const url = "http://127.0.0.1:"+server.address().port+"/";
  console.log("FraudShield · "+url+"\nCtrl+C pour arrêter la console.");
  if(process.argv.includes("--open") && process.platform==="win32") {
    require("node:child_process").spawn("rundll32.exe",["url.dll,FileProtocolHandler",url],{stdio:"ignore",detached:true}).unref();
  }
});

