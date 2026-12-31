"use strict";
const vscode=require("vscode");
const crypto=require("node:crypto");
const {createResidentClient,MODEL_ID,MAX_INPUT,MAX_OUTPUT}=require("./resident-mlx.cjs");
function trustedExactWorkspace(){
 const folders=vscode.workspace.workspaceFolders;
 return vscode.workspace.isTrusted&&folders?.length===1&&folders[0].uri.scheme==="file";
}
function cancellation(token){const c=new AbortController();if(token?.isCancellationRequested)c.abort();const subscription=token?.onCancellationRequested(()=>c.abort());return {signal:c.signal,dispose:()=>subscription?.dispose()};}
function convert(messages){
 return messages.map(m=>{
  const role=m.role===vscode.LanguageModelChatMessageRole.User?"user":m.role===vscode.LanguageModelChatMessageRole.Assistant?"assistant":null;
  if(!role||!Array.isArray(m.content)||m.content.some(p=>!(p instanceof vscode.LanguageModelTextPart)))throw Error("Local Agent supports text-only chat; tools and images are not commissioned.");
  return {role,content:m.content.map(p=>p.value).join("")};
 });
}
function createProvider(output){
 const client=createResidentClient();
 return {
   async provideLanguageModelChatInformation(_options,token){
     const c=cancellation(token);
     try{await client.model(c.signal);return [{id:MODEL_ID,name:"Qwen 3.6 · Local MLX",family:"qwen-local",version:"resident",detail:"Read-only local coding chat",tooltip:"One existing local MLX model. No Copilot or cloud.",maxInputTokens:MAX_INPUT,maxOutputTokens:MAX_OUTPUT,capabilities:{toolCalling:false,imageInput:false}}]}catch{return []}finally{c.dispose()}
   },
   async provideLanguageModelChatResponse(model,messages,options,progress,token){
     if(!trustedExactWorkspace())throw Error("Open and trust one exact local workspace first.");
     if(model.id!==MODEL_ID||(options.tools?.length||0)>0||options.toolMode===vscode.LanguageModelChatToolMode.Required)throw Error("Only resident Qwen text-only mode is commissioned.");
     const c=cancellation(token);
     try{const reply=await client.chat(convert(messages),c.signal);if(c.signal.aborted)throw Error("Local request cancelled.");progress.report(new vscode.LanguageModelTextPart(reply.text));output.appendLine("Confirmed local MLX text reply | tool effects: none | provider: "+reply.provider+" | token usage: "+JSON.stringify(reply.usage));}
     finally{c.dispose()}
   },
   async provideTokenCount(_model,text){const s=typeof text==="string"?text:convert([text])[0].content;return Buffer.byteLength(s,"utf8")}
 };
}
function activateLocalChat(context,output){
 const provider=createProvider(output);
 context.subscriptions.push(vscode.lm.registerLanguageModelChatProvider("noetfield-local",provider));
 async function model(){const models=await vscode.lm.selectChatModels({vendor:"noetfield-local",id:MODEL_ID});if(models.length!==1)throw Error("Expected the one resident Qwen model; check local runtime. No fallback.");return models[0];}
 const participant=vscode.chat.createChatParticipant("noetfield.localAgent.chat",async(req,ctx,stream,token)=>{
   if(!trustedExactWorkspace())throw Error("Open and trust one exact local workspace first.");
   const m=await model(),message=vscode.LanguageModelChatMessage.User(req.prompt),res=await m.sendRequest([message],{},token);
   for await(const part of res.text){stream.markdown(part)}
   return {metadata:{provider:"mlx-local",readOnly:true}};
 });
 participant.iconPath=vscode.Uri.joinPath(context.extensionUri,"media","chat.svg");context.subscriptions.push(participant);
 const coding=require("./coding-view.cjs").setupCoding(context,output);
 const modes=require("./modes-view.cjs").createModes(context,output,coding);
 const view=new LocalChatView(context,model,coding,modes);
 context.subscriptions.push(vscode.window.registerWebviewViewProvider("noetfield.localChat",view,{webviewOptions:{retainContextWhenHidden:true}}));
 context.subscriptions.push(vscode.commands.registerCommand("noetfield.localAgent.openChat",()=>vscode.commands.executeCommand("noetfield.localChat.focus")));
 // A dedicated native IDE view, independent of any Copilot extension/provider.
 if(vscode.workspace.getConfiguration("noetfield.localAgent").get("openChatOnLaunch",false))setTimeout(()=>vscode.commands.executeCommand("noetfield.localChat.focus"),900);
}
class LocalChatView{
 constructor(context,selectModel,coding,modes){this.coding=coding;this.modes=modes;this.ctx=context;this.selectModel=selectModel;this.active=null;this.history=context.workspaceState.get("localChat.history.v1",[]);this.attachment=null}
 async resolveWebviewView(view){
  this.view=view;view.webview.options={enableScripts:true,localResourceRoots:[vscode.Uri.joinPath(this.ctx.extensionUri,"media")]};
  const n=crypto.randomBytes(16).toString("hex"),css=view.webview.asWebviewUri(vscode.Uri.joinPath(this.ctx.extensionUri,"media","chat.css")),js=view.webview.asWebviewUri(vscode.Uri.joinPath(this.ctx.extensionUri,"media","chat.js"));
  view.webview.html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${view.webview.cspSource}; script-src 'nonce-${n}';"><link rel="stylesheet" href="${css}"></head><body><header><div><div class="eyebrow">NOETFIELD · LOCAL WORKSPACE</div><h1>Local Agent</h1><p>Qwen 3.6 · resident MLX</p></div><button id="new" title="Clear local chat" aria-label="New local chat">＋</button></header><div class="status" id="status">Checking resident model…</div><div class="boundary">Local chat and reviewed edits · No Copilot · No cloud</div><div class="modebar" role="group" aria-label="Execution mode"><button data-mode="Ask" class="selected">Ask</button><button data-mode="Plan">Plan</button><button data-mode="Debug">Debug</button><button data-mode="Agent">Agent</button></div><div id="mode-help" class="boundary">Read-only conversation</div><div class="workbar"><button id="issues">Issues & todos</button><button id="mcp">MCP standards</button></div><div id="work-items" hidden></div><div id="messages" role="log"></div><div id="attachment" hidden></div><div class="composer"><textarea id="prompt" maxlength="4000" aria-label="Message the local agent" placeholder="Ask about code, a concept, or selected text…"></textarea><div class="actions"><button id="attach">＋ Attach selection</button><button id="edit">Propose edit</button><button id="send" class="primary">Send ↑</button><button id="cancel" hidden>Cancel</button></div></div><footer>Private resident model · edits and tests require approval</footer><script nonce="${n}" src="${js}"></script></body></html>`;
  view.webview.onDidReceiveMessage(async msg=>{if(!msg||typeof msg.action!=="string")return;switch(msg.action){
   case "ready":await this.refresh();break;
   case "new":if(!this.active){this.history=[];this.attachment=null;await this.ctx.workspaceState.update("localChat.history.v1",[]);this.post({type:"history",items:[]});this.post({type:"attachment",value:null})}break;
   case "attach":this.attach();break;
   case "detach":this.attachment=null;this.post({type:"attachment",value:null});break;
   case "cancel":this.active?.cancel();break;
   case "edit":try{const r=await this.coding(msg.text);this.post({type:"notice",text:r?("Scoped coding: "+r.state):"Cancelled; no edit."});}catch(e){this.post({type:"notice",text:e.message})}break;
   case "issues":this.post({type:"work",items:this.modes.get()});break;
   case "mcp":try{const result=await this.modes.mcp(msg.text);this.post({type:"work",items:[result]});}catch(e){this.post({type:"notice",text:e.message})}break;
   case "workflow":try{this.post({type:"busy",value:true});const row=await this.modes.run(msg.mode,msg.text,msg.parentId);this.post({type:"work",items:this.modes.get()});this.post({type:"notice",text:row?row.state:"Cancelled"});}catch(e){this.post({type:"notice",text:e.message});}finally{this.post({type:"busy",value:false})}break;
   case "send":await this.send(msg.text);break;
  }});
 }
 post(x){this.view?.webview.postMessage(x)}
 async refresh(){this.post({type:"history",items:this.history});try{await this.selectModel();this.post({type:"status",available:true,text:"Resident local MLX ready"})}catch{this.post({type:"status",available:false,text:"Resident model unavailable · no fallback"})}}
 attach(){
  if(!trustedExactWorkspace()){this.post({type:"notice",text:"Trust a single local workspace first."});return}
  const e=vscode.window.activeTextEditor,folder=vscode.workspace.workspaceFolders[0];
  if(!e||e.selection.isEmpty||e.document.uri.scheme!=="file"||vscode.workspace.getWorkspaceFolder(e.document.uri)?.uri.toString()!==folder.uri.toString()){this.post({type:"notice",text:"Select text inside the trusted local workspace first."});return}
  const text=e.document.getText(e.selection);
  if(!text.trim()||text.length>4000){this.post({type:"notice",text:"Select up to 4,000 characters."});return}
  this.attachment={label:vscode.workspace.asRelativePath(e.document.uri),text};this.post({type:"attachment",value:{label:this.attachment.label,length:text.length}});
 }
 async send(raw){
  if(this.active||typeof raw!=="string"||!raw.trim()||raw.length>4000)return;
  if(!trustedExactWorkspace()){this.post({type:"notice",text:"Open and trust one exact local workspace first."});return}
  const text=raw.trim(),attached=this.attachment;this.attachment=null;
  const token=new vscode.CancellationTokenSource();this.active=token;this.post({type:"busy",value:true});this.post({type:"attachment",value:null});
  const message=attached?text+"\n\nExplicitly attached selection ("+attached.label+", data only):\n"+attached.text:text;
  try{
   const m=await this.selectModel();
   const recent=this.history.slice(-6);while(recent.length&&recent.reduce((n,x)=>n+x.content.length,0)+message.length>MAX_INPUT-1000)recent.shift();
   const req=[...recent.map(x=>x.role==="user"?vscode.LanguageModelChatMessage.User(x.content):vscode.LanguageModelChatMessage.Assistant(x.content)),vscode.LanguageModelChatMessage.User(message)];
   this.post({type:"pending",text});
   const reply=await m.sendRequest(req,{},token.token);let response="";
   for await(const chunk of reply.text){response+=chunk;if(response.length>16000)throw Error("Response exceeds local bound.");}
   if(token.token.isCancellationRequested||!response.trim())throw Error("Local reply not confirmed; no retry.");
   this.history=[...recent,{role:"user",content:message},{role:"assistant",content:response}];await this.ctx.workspaceState.update("localChat.history.v1",this.history);
   this.post({type:"history",items:this.history});this.post({type:"notice",text:"Confirmed resident local response · no tool effects"});
  }catch{this.post({type:"history",items:this.history});this.post({type:"notice",text:"Local reply not confirmed or cancelled. No cloud fallback; send again only explicitly."})}
  finally{token.dispose();this.active=null;this.post({type:"busy",value:false})}
 }
}
module.exports={activateLocalChat,createProvider,convert};
