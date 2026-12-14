const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const scripts = [...html.matchAll(/<script\\b[^>]*>([\\s\\S]*?)<\\/script>/gi)]
  .map(match => match[1])
  .filter(source => source.trim().length);
if (!scripts.length) throw new Error("No inline JavaScript was found in index.html");
scripts.forEach((source, index) => new vm.Script(source, { filename: "index.inline." + index + ".js" }));
console.log("Inline JavaScript syntax passed (" + scripts.length + " block).");
