"use strict";
const fs=require("node:fs/promises"),path=require("node:path"),os=require("node:os"),{execFile,spawn}=require("node:child_process"),{promisify}=require("node:util"),crypto=require("node:crypto");
const git=promisify(execFile), PIN="2fb8ddd27cfcf0f8f8156837f9dda130627f9bf6";
const DEFAULT=path.join(os.homedir(),"Projects/noetfield-cloud-reference-study-20261231/OPERATING-STANDARDS");
const safe=p=>typeof p==="string"&&p.length<240&&!p.startsWith("/")&&!p.includes("\\")&&!p.split("/").some(x=>x.startsWith(".")||/^(secrets?|credentials?|node_modules|vendor|dist|build|private-keys?)$/i.test(x))&&!/(secret|credential|token|password|\.pem|\.key|\.pfx)/i.test(p)&&(/\.(md|txt|json|ya?ml|toml|mjs|cjs|js|tsx?|py|rs|go|java|sql|html|css)$/i.test(p)||/^(README|AGENTS|Dockerfile|Makefile)$/i.test(p));
const cleanEnv={PATH:"/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin",GIT_OPTIONAL_LOCKS:"0",GIT_TERMINAL_PROMPT:"0",HOME:os.homedir(),NO_COLOR:"1"};
async function g(root,args,maxBuffer=4194304){return (await git("/usr/bin/git",["-C",root,...args],{encoding:"utf8",timeout:5000,maxBuffer,env:cleanEnv})).stdout}
async function inspect(root,goal){
 root=await fs.realpath(root);
 if((await fs.realpath((await g(root,["rev-parse","--show-toplevel"])).trim()))!==root)throw Error("Open exact repository root.");
 const revision=(await g(root,["rev-parse","HEAD"])).trim();
 const tree=(await g(root,["ls-tree","-r","-z",revision])).split("\0").flatMap(l=>{const m=/^(100644|100755) blob ([a-f0-9]+)\t(.+)$/.exec(l);return m&&safe(m[3])?[{path:m[3],blob:m[2]}]:[]});
 const terms=String(goal).toLowerCase().match(/[a-z0-9_]{3,}/g)?.slice(0,15)||[];
 const rank=f=>terms.reduce((n,t)=>n+(f.path.toLowerCase().includes(t)?10:0),0)+(/(^|\/)(README|AGENTS|package\.json|pyproject\.toml|Cargo\.toml|go\.mod)/i.test(f.path)?5:0)+(/\.test\./.test(f.path)?2:0);
 const picked=tree.slice().sort((a,b)=>rank(b)-rank(a)||a.path.localeCompare(b.path)).slice(0,8),sources=[];
 let remaining=12000;
 for(const f of picked){try{const size=Number((await g(root,["cat-file","-s",f.blob])).trim());if(size>65536||remaining<300)continue;const content=(await g(root,["cat-file","blob",f.blob],70000)); const finding=content.slice(0,Math.min(2000,remaining));if(!finding.trim()||finding.includes("\0"))continue;remaining-=finding.length;sources.push({id:"repo-"+(sources.length+1),ref:"git:"+revision+":"+f.path,kind:"OBSERVED",finding,blob:f.blob,path:f.path,inspected_at:new Date().toISOString(),truncated:finding.length<content.length})}catch{}}
 return {revision,indexed:tree.length,inspected:sources.length,sources,workingTree:"NOT_INSPECTED; committed evidence only",paths:tree.slice().sort((a,b)=>rank(b)-rank(a)||a.path.localeCompare(b.path)).slice(0,30).map(x=>x.path)};
}
async function nodeExecutable(){for(const p of ["/opt/homebrew/bin/node","/usr/local/bin/node","/usr/bin/node"])try{await fs.access(p,1);return p}catch{}throw Error("Local Node CLI unavailable.")}
async function operatingMcp(tool,input,root=DEFAULT){
 if(!["planning_prepare","planning_critique","standards_search","design_profiles"].includes(tool))throw Error("Only source-owned read-only MCP planning tools are allowed.");
 root=await fs.realpath(root);if((await g(root,["rev-parse","HEAD"])).trim()!==PIN)throw Error("Operating Standards MCP exact source revision not available.");
 await g(root,["diff","--quiet","HEAD","--","src","registry.json","source-inventory.json","package.json"]);if((await g(root,["status","--porcelain","--untracked-files=all","--","src","registry.json","source-inventory.json","package.json"])).trim())throw Error("Operating Standards source is modified.");
 const node=await nodeExecutable(),entry=path.join(root,"src/mcp.mjs");
 const payload=[{jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2025-11-25",capabilities:{},clientInfo:{name:"Noetfield Code OSS",version:"0.4"}}},{jsonrpc:"2.0",method:"notifications/initialized"},{jsonrpc:"2.0",id:2,method:"tools/list"},{jsonrpc:"2.0",id:3,method:"tools/call",params:{name:tool,arguments:input}}].map(x=>JSON.stringify(x)).join("\n")+"\n";
 return new Promise((resolve,reject)=>{const cp=spawn(node,[entry],{cwd:root,env:cleanEnv,shell:false,stdio:["pipe","pipe","ignore"]});let out="",overflow=false;const timer=setTimeout(()=>{cp.kill("SIGKILL");reject(Error("MCP timeout."))},7000);cp.stdout.on("data",b=>{out+=b;if(out.length>1000000){overflow=true;cp.kill("SIGKILL")}});cp.on("error",e=>{clearTimeout(timer);reject(e)});cp.on("close",code=>{clearTimeout(timer);try{if(code!==0||overflow)throw Error();const rows=out.trim().split("\n").map(JSON.parse),init=rows.find(x=>x.id===1)?.result,list=rows.find(x=>x.id===2)?.result?.tools,reply=rows.find(x=>x.id===3)?.result;if(init?.serverInfo?.name!=="operating-standards"||!list?.some(t=>t.name===tool)||!reply||reply.isError)throw Error();resolve({server:init.serverInfo,revision:PIN,tool,toolCount:list.length,data:reply.structuredContent})}catch{reject(Error("Operating Standards MCP response not verified."))}});cp.stdin.end(payload)});
}
function issue(goal,mode,detail){return {id:crypto.randomUUID(),goal:goal.slice(0,1500),mode,state:"OPEN",createdAt:new Date().toISOString(),detail, todos:[{title:"Inspect evidence",state:"OPEN"},{title:"Review next decision",state:"OPEN"},{title:"Execute approved change",state:"OPEN"},{title:"Verify independent test",state:"OPEN"}]}}
module.exports={safe,inspect,operatingMcp,nodeExecutable,issue,PIN,DEFAULT};
