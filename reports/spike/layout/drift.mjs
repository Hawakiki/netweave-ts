import ts from "../node_modules/typescript/lib/typescript.js"; import fs from "node:fs";
const rt = JSON.parse(fs.readFileSync("../../keys.json","utf8")); 
const root="node_modules/@rbxts/netweave/src/";
const p = ts.createProgram([root+"netweave.d.ts"], {noLib:true,strict:true,moduleResolution:ts.ModuleResolutionKind.Node10,module:ts.ModuleKind.CommonJS});
const c = p.getTypeChecker();
for (const [name,file] of [["nw","netweave.d.ts"],["t","types/index.d.ts"]]) {
 const sf = p.getSourceFile(root+file); const sym = c.getSymbolAtLocation(sf);
 let ex = c.getExportsOfModule(sym).filter(s=>s.flags & ts.SymbolFlags.Value).map(s=>s.name);
 const have = new Set(ex), want = rt[name].map(k=>k.split(":")[0]);
 console.log(name, "runtime", want.length, "declared", ex.length, "missing", want.filter(k=>!have.has(k)).length, "extra", ex.filter(k=>!want.includes(k)));
}
