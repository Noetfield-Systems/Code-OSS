"use strict";
const vscode=require("vscode"),crypto=require("node:crypto"),fs=require("node:fs/promises"),path=require("node:path");
const {createResidentClient}=require("./resident-mlx.cjs");
const {parseCandidate,snapshot,unchanged,sha,runNodeTest}=require("./coding-workflow.cjs");
function setupCoding(context,output,ui=vscode.window){
 const candidates=new Map();
 const scheme=ui===vscode.window?"noetfield-proposal":"noetfield-proposal-fixture";
 context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(scheme,{provideTextDocumentContent:u=>candidates.get(u.path)||""}));
 let busy=false;
 const notify=x=>output.appendLine(x);
 async function run(goal){
  if(busy)throw Error("A scoped coding workflow is already active.");
  const folders=vscode.workspace.workspaceFolders,editor=vscode.window.activeTextEditor;
  if(!vscode.workspace.isTrusted||folders?.length!==1||folders[0].uri.scheme!=="file"||!editor||editor.document.uri.scheme!=="file"||editor.document.isDirty)throw Error("Trust one local workspace and open a saved source file in its editor.");
  busy=true;const id=crypto.randomUUID();let uri;
  try{
   const source=await snapshot(folders[0].uri.fsPath,editor.document.uri.fsPath);
   if(!goal||typeof goal!=="string"||!goal.trim()||goal.length>1500)throw Error("Enter an edit request of up to 1,500 characters.");
   const selected=await ui.showOpenDialog({title:"Choose one existing local Node test for independent verification",defaultUri:folders[0].uri,canSelectFiles:true,canSelectFolders:false,canSelectMany:false,filters:{"Node test":["js","cjs","mjs"]}});
   if(!selected?.length)return {state:"CANCELLED",id};
   const test={...await snapshot(source.root,selected[0].fsPath,{test:true}),test:true};if(test.file===source.file)throw Error("Source and independent test must be different files.");
   const node=(await Promise.all(["/opt/homebrew/bin/node","/usr/local/bin/node","/usr/bin/node"].map(async p=>{try{await fs.access(p,1);return p}catch{return null}}))).find(Boolean);if(!node)throw Error("Local Node CLI not installed.");
   const permission=await ui.showInformationMessage("Send only "+source.rel+" and your request to resident MLX? Existing test stays private and unmodified.",{modal:true},"Propose edit");if(permission!=="Propose edit")return {state:"CANCELLED",id};
   const reply=await createResidentClient().chat([{role:"user",content:JSON.stringify({task:goal,file:source.rel,source:source.text,expected:"Complete replacement of this file only. Preserve unrelated behavior."})}],undefined,{coding:true});
   const candidate=parseCandidate(reply.text);if(candidate.replacement===source.text)throw Error("Model proposed no change.");
   uri=vscode.Uri.parse(scheme+":/"+id+"/"+path.basename(source.file));candidates.set(uri.path,candidate.replacement);
   await vscode.commands.executeCommand("vscode.diff",vscode.Uri.file(source.file),uri,"Review local proposal · "+source.rel,{preview:false});
   const approval=await ui.showInformationMessage(candidate.summary+"\n\nApply reviewed full-file diff to "+source.rel+"?",{modal:true},"Approve and apply");if(approval!=="Approve and apply")return {state:"REJECTED",id};
   await unchanged(source);await unchanged(test);
   const doc=await vscode.workspace.openTextDocument(vscode.Uri.file(source.file));if(doc.isDirty||sha(doc.getText())!==source.sha)throw Error("Editor changed since review; no edit applied.");
   const edit=new vscode.WorkspaceEdit();edit.replace(doc.uri,new vscode.Range(doc.positionAt(0),doc.positionAt(doc.getText().length)),candidate.replacement);
   if(!await vscode.workspace.applyEdit(edit)||!await doc.save())throw Error("Edit or save failure; inspect editor before retry.");
   const applied=await snapshot(source.root,source.file);if(applied.sha!==sha(candidate.replacement))throw Error("Saved bytes differ from approved candidate; inspect file.");
   const receipt={id,state:"APPLIED_NOT_TESTED",file:source.rel,before:source.sha,after:applied.sha,test:test.rel,testSHA:test.sha,model:reply.model,usage:reply.usage,approved:true,at:new Date().toISOString()};
   async function record(){await context.workspaceState.update("coding.receipts.v1",[...context.workspaceState.get("coding.receipts.v1",[]).slice(-49),receipt]);notify(JSON.stringify(receipt));}
   await record();
   const accept=await ui.showWarningMessage("Run existing test? "+node+" --test "+test.rel+"\nNode tests execute local code and are not sandboxed; proceed only if you trust this workspace and the reviewed changes.",{modal:true},"Run trusted test");
   if(accept!=="Run trusted test")return receipt;
   await unchanged(test);await unchanged(applied);
   const result=await runNodeTest(node,test);
   const after=await snapshot(source.root,source.file);await unchanged(test);
   receipt.state=result.passed&&after.sha===applied.sha?"VERIFIED_LOCAL":"TEST_FAILED_OR_CHANGED";receipt.verification={...result,output:result.output.slice(0,16000),postSHA:after.sha};await record();output.show(true);return receipt;
  }finally{busy=false;}
 }
 if(ui===vscode.window)context.subscriptions.push(vscode.commands.registerCommand("noetfield.localAgent.scopedEdit",async()=>{try{const g=await vscode.window.showInputBox({title:"Propose scoped edit",prompt:"Open the exact saved file first; then describe one requested modification."});if(g){const r=await run(g);vscode.window.showInformationMessage("Scoped coding workflow: "+r.state)}}catch(e){vscode.window.showErrorMessage(e.message)}}));
 return run;
}
module.exports={setupCoding};
