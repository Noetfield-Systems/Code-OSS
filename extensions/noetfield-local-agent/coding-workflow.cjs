"use strict";
const fs=require("node:fs/promises"),path=require("node:path"),crypto=require("node:crypto"),{spawn}=require("node:child_process");
const LIMIT=6000,sha=s=>crypto.createHash("sha256").update(s).digest("hex");
function parseCandidate(text){
 let s=text.trim().replace(/^```(?:json)?\s*\n/,"").replace(/\n```$/,"");
 let p;try{p=JSON.parse(s)}catch{throw Error("Model did not return a valid scoped edit; nothing changed.")}
 if(!p||Object.keys(p).sort().join(",")!=="replacement,summary"||typeof p.replacement!=="string"||!p.replacement.trim()||Buffer.byteLength(p.replacement)>LIMIT||typeof p.summary!=="string"||!p.summary.trim()||p.summary.length>300)throw Error("Invalid or oversized candidate; nothing changed.");
 return p;
}
async function snapshot(root,file,{test=false}={}){
 const r=await fs.realpath(root), f=path.resolve(file),rel=path.relative(r,f);
 if(!rel||rel.startsWith("..")||path.isAbsolute(rel)||rel.split(path.sep).some(x=>x.startsWith(".")||["node_modules","vendor","dist"].includes(x)))throw Error("File outside permitted workspace scope.");
 if(!(test?/\.test\.(?:js|cjs|mjs)$/:/\.(?:js|cjs|mjs|ts|tsx|jsx|json|md|css|html|py)$/).test(f))throw Error("Select a supported source file or existing .test.js/.test.cjs/.test.mjs.");
 if(await fs.realpath(f)!==f)throw Error("Symlinks are not supported.");
 const st=await fs.lstat(f);if(!st.isFile()||st.nlink!==1||st.size>LIMIT)throw Error("File is not a bounded regular file.");
 const b=await fs.readFile(f),text=b.toString("utf8");if(!Buffer.from(text).equals(b)||text.includes("\0"))throw Error("Only UTF-8 text files are supported.");
 return {root:r,file:f,rel,text,sha:sha(text)};
}
async function unchanged(s){const n=await snapshot(s.root,s.file,{test:Boolean(s.test)});if(n.sha!==s.sha)throw Error("File has changed since review; re-propose.");return n;}
function runNodeTest(executable,s,{timeoutMs=20000}={}){
 return new Promise((resolve,reject)=>{
  const start=Date.now(),cp=spawn(executable,["--test",s.file],{cwd:s.root,shell:false,env:{PATH:path.dirname(executable)+":/usr/bin:/bin",HOME:s.root,NO_COLOR:"1"},stdio:["ignore","pipe","pipe"],detached:process.platform!=="win32"});
  let output="",timedOut=false;
  const push=b=>{if(output.length<16000)output+=b.toString().slice(0,16000-output.length)};cp.stdout.on("data",push);cp.stderr.on("data",push);
  const stop=setTimeout(()=>{timedOut=true;try{process.kill(process.platform!=="win32"?-cp.pid:cp.pid,"SIGKILL")}catch{}},timeoutMs);
  cp.on("error",e=>{clearTimeout(stop);reject(e)});cp.on("close",(code,signal)=>{clearTimeout(stop);resolve({code,signal,timedOut,elapsedMs:Date.now()-start,output,passed:code===0&&!timedOut})});
 });
}
module.exports={LIMIT,sha,parseCandidate,snapshot,unchanged,runNodeTest};
