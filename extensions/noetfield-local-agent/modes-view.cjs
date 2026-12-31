"use strict";
const vscode=require("vscode"),crypto=require("node:crypto");
const {inspect,operatingMcp,nodeExecutable,issue}=require("./modes-core.cjs");
const {snapshot,unchanged,runNodeTest}=require("./coding-workflow.cjs");
const {createResidentClient}=require("./resident-mlx.cjs");
function createModes(context,output,coding,ui=vscode.window){
 let busy=false;
 const get=()=>context.workspaceState.get("noetfield.localIssues.v1",[]);
 async function save(row){const list=get().filter(x=>x.id!==row.id);await context.workspaceState.update("noetfield.localIssues.v1",[...list.slice(-39),row]);output.appendLine(JSON.stringify(row));return row}
 function workspace(){const f=vscode.workspace.workspaceFolders;if(!vscode.workspace.isTrusted||f?.length!==1||f[0].uri.scheme!=="file")throw Error("Trust one exact local workspace.");return f[0].uri}
 async function run(mode,goal,parentId){
  if(busy)throw Error("A local workflow is already active.");
  if(typeof goal!=="string"||!goal.trim()||goal.length>1500)throw Error("Enter a bounded objective of up to 1,500 characters.");
  const root=workspace();
  const row=issue(goal,mode,{});if(parentId){const parent=get().find(x=>x.id===parentId&&x.mode==="Plan");if(!parent)throw Error("Plan not found.");row.parentId=parentId;}busy=true;
  try{
   if(mode==="Plan"){
    const evidence=await inspect(root.fsPath,goal);
    const meta=await operatingMcp("planning_prepare",{objective:goal,mode:"DEEP",audience:"AGENT",sources:evidence.sources.map(x=>({...x,finding:x.finding.slice(0,850)})),context:{revision:evidence.revision,workingTree:evidence.workingTree}});
    row.detail={revision:evidence.revision,indexed:evidence.indexed,inspected:evidence.inspected,workingTree:evidence.workingTree,refs:evidence.sources.map(({id,ref,path,blob,truncated})=>({id,ref,path,blob,truncated})),mcp:{server:meta.server,revision:meta.revision,tool:meta.tool,toolCount:meta.toolCount,status:meta.data.status},decisionQuestions:["Which measured outcome or acceptance test should define success?","Should the change remain a single-file repair or require a separately approved wider scope?","Which observed baseline must remain unchanged?"]};
    row.state="EVIDENCE_READY";row.todos[0].state="DONE";
    await save(row);
    const a=await ui.showInformationMessage("Read "+evidence.inspected+" committed excerpts from "+evidence.indexed+" indexed files. Send these excerpts and objective to resident local MLX for a proposed plan? No edits or tests.",{modal:true},"Draft plan");
    if(a==="Draft plan"){
     const p=meta.data.prompt;if(typeof p!=="string"||p.length>30000)throw Error("Canonical planning context exceeds proposal budget.");
     const reply=await createResidentClient().chat([{role:"user",content:p}],undefined,{planning:true});
     row.detail.modelDraft=reply.text;row.detail.usage=reply.usage;
     try{const candidate=JSON.parse(reply.text.replace(/^```(?:json)?\s*\n/,"").replace(/\n```$/,""));const envelope={schema:"noetfield.planning-quality.v1",audience:"AGENT",mode:"DEEP",material:true};for(const [k,v] of Object.entries(envelope)){if(Object.hasOwn(candidate,k)&&candidate[k]!==v)throw Error("Candidate conflicts with host envelope.");}const effective={...candidate,...envelope};row.detail.hostEnvelopeFields=envelope;const review=await operatingMcp("planning_critique",effective);row.detail.canonicalReview=review.data;row.state=review.data.ok?"DRAFT_PLAN_REVIEW":"DRAFT_PLAN_REPAIR";if(candidate.decision_requested)row.detail.modelDecision=candidate.decision_requested;}catch{row.state="DRAFT_PLAN_REPAIR";row.detail.canonicalReview={ok:false,reason:"Candidate JSON or structural review unavailable."}}await save(row);
    }
   }else if(mode==="Debug"){
    const selected=await ui.showOpenDialog({title:"Select one existing trusted Node test to reproduce",defaultUri:root,canSelectFiles:true,canSelectFolders:false,canSelectMany:false,filters:{"Node test":["js","cjs","mjs"]}});if(!selected?.length)return;
    const t={...await snapshot(root.fsPath,selected[0].fsPath,{test:true}),test:true};const node=await nodeExecutable();
    const a=await ui.showWarningMessage("Run existing code without applying edits? "+node+" --test "+t.rel+" (trusted code, not sandboxed).",{modal:true},"Run trusted test");if(a!=="Run trusted test")return;
    await unchanged(t);const result=await runNodeTest(node,t);await unchanged(t);
    row.detail={test:t.rel,testSHA:t.sha,result};row.state=result.passed?"REPRODUCTION_PASSED":"REPRODUCED_FAILURE";row.todos[0].state="DONE";row.todos[3].state=result.passed?"DONE":"OPEN";
   }else if(mode==="Agent"){
    row.state="AWAITING_APPROVAL";await save(row);const result=await coding(goal);
    row.detail={codingReceipt:result||null};row.state=result?.state||"CANCELLED";if(result?.approved){row.todos[1].state="DONE";row.todos[2].state="DONE"}if(result?.state==="VERIFIED_LOCAL"){row.todos[0].state="DONE";row.todos[3].state="DONE";row.state="VERIFIED_LOCAL"}
   }else throw Error("Unknown workflow.");
   if(row.parentId&&row.state==="VERIFIED_LOCAL"){const parent=get().find(x=>x.id===row.parentId);if(parent){parent.todos[1].state="DONE";parent.todos[2].state="DONE";parent.todos[3].state="DONE";parent.detail.childReceipt=row.id;parent.state="LOCAL_STEP_VERIFIED";await save(parent)}}
   return await save(row);
  }catch(e){row.state="BLOCKED";row.detail={...row.detail,error:e.message};await save(row);throw e}finally{busy=false}
 }
 async function mcp(query){workspace();const result=await operatingMcp("standards_search",{query:String(query||"planning").slice(0,200)});const row={id:crypto.randomUUID(),goal:"Standards lookup",mode:"MCP",state:"READ_ONLY_CONFIRMED",createdAt:new Date().toISOString(),detail:result,todos:[]};await save(row);return row}
 return {run,mcp,get};
}
module.exports={createModes};
