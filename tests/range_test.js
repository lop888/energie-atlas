const fs = require("fs");
const src = fs.readFileSync(process.argv[2], "utf8");
const a = src.indexOf("const MONL = ");
const b = src.indexOf("function rangeOpts()");
const code = src.slice(a, b) + "\nmodule.exports = resolveRange;";
const m = { exports: {} };
new Function("module", code)(m);
const RR = m.exports;
const realNow = Date.now;
for (const d of ["2026-03-31T12:00:00", "2026-05-31T12:00:00", "2028-02-29T12:00:00", "2026-10-31T12:00:00"]) {
  const t = new Date(d).getTime(); Date.now = () => t;
  for (const s of ["last:1mo", "last:12mo"]) {
    const r = RR(s);
    console.log(d, s, "->", new Date(r.t0).toString().slice(0, 24), "Tage:", ((r.t1 - r.t0) / 864e5).toFixed(2));
  }
}
Date.now = realNow;
