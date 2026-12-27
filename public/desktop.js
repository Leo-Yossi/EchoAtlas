const key=location.hash.slice(1)||sessionStorage.atlasKey
if(key){sessionStorage.atlasKey=key;history.replaceState(null,'','/')}
async function holdWindow(){
 try{
  const response=await fetch('/rpc',{method:'POST',headers:{Authorization:'Bearer '+key,'X-Atlas-Window':'open'}})
  if(!response.ok)return
  const reader=response.body.getReader()
  while(!(await reader.read()).done){}
 }catch{}
 setTimeout(holdWindow,5000)
}
if(key)holdWindow()
async function call(...args){
 const response=await fetch('/rpc',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(args)})
 const data=await response.json()
 if(!response.ok)throw Error(data||'连接已失效，请重新打开桌面端')
 return data
}
window.atlas={call,async changed(fn){
 let last=await call('changes')
 async function poll(){
 try{
 const next=await call('changes')
 if(next[1]!==last[1])await fn('pair')
 if(next[0]!==last[0])await fn('media')
 last=next
 }catch{}
 setTimeout(poll,750)
 }
 poll()
}}
