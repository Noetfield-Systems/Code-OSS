const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs/promises"),os=require("node:os"),path=require("node:path");
const {parseCandidate,snapshot,unchanged,runNodeTest,sha}=require("./coding-workflow.cjs");
async function fixture(fn){const d=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),"nof-code-"));try{await fn(d)}finally{await fs.rm(d,{recursive:true,force:true})}}
test("exact full file proposal only",()=>{assert.deepEqual(parseCandidate('{"summary":"fix","replacement":"x"}'),{summary:"fix",replacement:"x"});for(const s of ['{}','{"summary":"fix","replacement":"x","path":"/tmp"}','{"summary":"fix","replacement":""}','shell'])assert.throws(()=>parseCandidate(s))});
test("reject traversal, private, symlink, unsupported and modified files",()=>fixture(async d=>{const f=path.join(d,"a.cjs");await fs.writeFile(f,"a");const old=await snapshot(d,f);assert.equal(old.sha,sha("a"));const sy=path.join(d,"b.cjs");await fs.symlink(f,sy);await assert.rejects(snapshot(d,sy));await assert.rejects(snapshot(d,"/tmp/x.js"));await fs.mkdir(path.join(d,".git"));await fs.writeFile(path.join(d,".git","x.js"),"x");await assert.rejects(snapshot(d,path.join(d,".git","x.js")));await fs.writeFile(f,"b");await assert.rejects(unchanged(old));}));
test("actual separate Node verifier detects before and after",()=>fixture(async d=>{
 const source=path.join(d,"calc.cjs"),t=path.join(d,"calc.test.cjs");
 await fs.writeFile(source,"exports.add=(a,b)=>a-b;\n");await fs.writeFile(t,'const a=require("node:assert/strict");require("node:test")("addition",()=>a.equal(require("./calc.cjs").add(2,3),5));\n');
 const s=await snapshot(d,source),v={...await snapshot(d,t,{test:true}),test:true};assert.equal((await runNodeTest(process.execPath,v)).passed,false);
 const p=parseCandidate('{"summary":"add","replacement":"exports.add=(a,b)=>a+b;"}');await unchanged(s);await fs.writeFile(source,p.replacement);await unchanged(v);
 const r=await runNodeTest(process.execPath,v);assert.equal(r.passed,true);assert.match(r.output,/pass 1/);assert.equal((await snapshot(d,source)).sha,sha(p.replacement));
}));
test("fixed argv timeout",()=>fixture(async d=>{const p=path.join(d,"wait.test.cjs");await fs.writeFile(p,'setInterval(()=>{},1000)');const s=await snapshot(d,p,{test:true});assert.equal((await runNodeTest(process.execPath,s,{timeoutMs:100})).timedOut,true)}));
