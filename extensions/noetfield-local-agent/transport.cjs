"use strict";
const BASE="http://127.0.0.1:18642";
function validId(id){return typeof id==="string"&&id.length>=1&&id.length<=128&&!/[^A-Za-z0-9_-]/.test(id)}
function validKey(key){return typeof key==="string"&&key.length>0&&!/[^!-~]/.test(key)}
function createHermesClient(fetchImpl,key){
  if(typeof fetchImpl!=="function"||!validKey(key))throw new Error("Invalid local gateway configuration.");
  async function post(route,body,timeoutMs){
    if(!Number.isInteger(timeoutMs)||timeoutMs<1000||timeoutMs>240000)throw new Error("Invalid request timeout.");
    try{
      const response=await fetchImpl(BASE+route,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+key},body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(timeoutMs)});
      if(!response||![200,201].includes(response.status))throw new Error();
      const data=await response.json();
      if(!data||typeof data!=="object"||Array.isArray(data))throw new Error();
      return {status:response.status,data};
    }catch{throw new Error("Local Agent response uncertain; reconcile session before retry.");}
  }
  return {
    async createSession(id,title){
      if(!validId(id)||typeof title!=="string"||!title.trim()||title.length>128)throw new Error("Invalid session metadata.");
      const {status,data}=await post("/api/sessions",{id,title,system_prompt:"Noetfield IDE scoped candidate session. Do not claim filesystem edits, code execution, repository effects or acceptance unless independently evidenced."},15000);
      if(status!==201||data.session?.id!==id&&data.session?.session_id!==id)throw new Error("Local Agent session identity unverified.");
      return id;
    },
    async chat(id,input,timeoutMs=120000){
      if(!validId(id)||typeof input!=="string"||!input.trim()||input.length>24000)throw new Error("Invalid session or input.");
      const {status,data}=await post("/api/sessions/"+id+"/chat",{input},timeoutMs);
      if(status!==200||data.status!=="completed"||data.session_id!==id||typeof data.message?.content!=="string")throw new Error("Local Agent result unconfirmed; reconcile before retry.");
      return {session_id:id,status:"completed",content:data.message.content};
    }
  }
}
module.exports={createHermesClient,validId,validKey};
