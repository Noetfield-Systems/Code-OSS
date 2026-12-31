"use strict";
const api=acquireVsCodeApi(),$=x=>document.getElementById(x);
function post(action,extra={}){api.postMessage({action,...extra})}
function message(role,text){const d=document.createElement("article");d.className="bubble "+role;const title=document.createElement("div");title.className="speaker";title.textContent=role==="user"?"You":"Local Agent";const body=document.createElement("div");body.textContent=text;d.append(title,body);$("messages").append(d)}
function history(items){$("messages").replaceChildren();if(!items.length){const empty=document.createElement("div");empty.className="empty";const title=document.createElement("b");title.textContent="Start a local conversation";empty.append(title,document.createTextNode("Ask a coding question, or explicitly attach selected text from this workspace."));$("messages").append(empty)}else items.forEach(x=>message(x.role,x.content));$("messages").scrollTop=$("messages").scrollHeight}
$("send").onclick=()=>{const t=$("prompt").value.trim();if(t){post("send",{text:t});$("prompt").value=""}};
$("prompt").addEventListener("keydown",e=>{if((e.metaKey||e.ctrlKey)&&e.key==="Enter")$("send").click()});
$("edit").onclick=()=>{const t=$("prompt").value.trim();if(t)post("edit",{text:t})};
$("attach").onclick=()=>post("attach");$("new").onclick=()=>post("new");$("cancel").onclick=()=>post("cancel");
window.addEventListener("message",e=>{const m=e.data;if(m.type==="history")history(m.items);if(m.type==="status"){$("status").textContent=m.text;$("status").classList.toggle("ready",m.available)}if(m.type==="notice")$("status").textContent=m.text;if(m.type==="pending"){document.querySelector(".empty")?.remove();message("user",m.text);message("assistant","Waiting for resident local MLX…")}if(m.type==="busy"){$("send").disabled=m.value;$("new").disabled=m.value;$("cancel").hidden=!m.value}if(m.type==="attachment"){const d=$("attachment");d.hidden=!m.value;d.replaceChildren();if(m.value){d.append(document.createTextNode(m.value.label+" · "+m.value.length+" characters"));const b=document.createElement("button");b.textContent="Remove";b.onclick=()=>post("detach");d.append(b)}}});
post("ready")
