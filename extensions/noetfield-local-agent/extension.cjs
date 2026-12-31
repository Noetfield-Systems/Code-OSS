"use strict";
const vscode=require("vscode");
const fs=require("node:fs/promises");
const path=require("node:path");
const crypto=require("node:crypto");
const {createHermesClient,validKey}=require("./transport.cjs");
async function client(){
  const dir=vscode.workspace.getConfiguration("noetfield.localAgent").get("profileDirectory","");
  if(typeof dir!=="string"||!path.isAbsolute(dir))throw new Error("Select the existing local Hermes profile in machine settings first.");
  const keyFile=path.join(dir,".env");
  const st=await fs.lstat(keyFile);if(!st.isFile()||st.isSymbolicLink()||(process.platform!=="win32"&&(st.mode&0o077)!==0))throw new Error("Local gateway credential file is not private.");
  const matches=(await fs.readFile(keyFile,"utf8")).split(/\r?\n/).filter(x=>x.startsWith("API_SERVER_KEY="));
  if(matches.length!==1)throw new Error("Local gateway credential not configured.");
  const key=matches[0].slice("API_SERVER_KEY=".length);if(!validKey(key))throw new Error("Invalid local gateway credential.");
  return createHermesClient(globalThis.fetch,key);
}
function activate(context){
  const output=vscode.window.createOutputChannel("Noetfield Local Agent");
  context.subscriptions.push(output);
  require("./local-chat.cjs").activateLocalChat(context,output);
  let active=false;
  context.subscriptions.push(vscode.commands.registerCommand("noetfield.localAgent.githubStatus",async()=>{
    const scopes=["read:user","repo","user:email","workflow"];
    const session=await vscode.authentication.getSession("github",scopes,{silent:true});
    vscode.window.showInformationMessage(session?"GitHub identity is available to this extension. Selected repository access and execution permission still require separate verification.":"GitHub identity is not yet granted to this extension. Use the existing Accounts sign-in and review access.");
  }));
  context.subscriptions.push(vscode.commands.registerCommand("noetfield.localAgent.open",async()=>{
    if(active)return vscode.window.showInformationMessage("A local agent request is already active.");
    if(!vscode.workspace.isTrusted){vscode.window.showWarningMessage("Open and trust the exact authorized workspace first.");return;}
    const folders=vscode.workspace.workspaceFolders;
    if(!folders||folders.length!==1||folders[0].uri.scheme!=="file"){vscode.window.showWarningMessage("Open one local workspace first.");return;}
    const goal=await vscode.window.showInputBox({title:"Noetfield Local Agent",prompt:"Enter the bounded engineering task (read-only candidate until tools are commissioned)"});if(!goal?.trim())return;
    active=true;
    try{
      const c=await client();
      const root=folders[0].uri.fsPath;
      const key="noetfield.localAgent."+crypto.createHash("sha256").update(root).digest("hex");
      let session=context.workspaceState.get(key);
      if(!session){
        session="nof-ide-"+crypto.randomUUID();await c.createSession(session,"Noetfield IDE "+session.slice(-12));
        await context.workspaceState.update(key,session);
      }
      output.show(true);output.appendLine("Local session: "+session+" | candidate-only; execution/verification not claimed");
      const result=await c.chat(session,goal);
      output.appendLine(result.content);
    }catch(e){vscode.window.showErrorMessage(e instanceof Error?e.message:"Local Agent failed.");}
    finally{active=false;}
  }));
}
module.exports={activate};
