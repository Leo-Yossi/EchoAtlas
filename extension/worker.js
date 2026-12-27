const ready = chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})
async function handle(msg, sender){
  await ready
  const pair = sender.url === chrome.runtime.getURL('popup.html')
  if (!pair && (!sender.tab || !/^https?:/.test(sender.url))) throw Error('来源无效')
  const {token} = await chrome.storage.local.get('token')
  if (!pair && !token) throw Error('请点击工具栏上的插件图标完成配对')
  const status = !pair && msg.status
  const res = await fetch('http://127.0.0.1:18376/api/'+(pair?'pair':status?'status?url='+encodeURIComponent(status):'capture'),{
    method:status?'GET':'POST',redirect:'error',signal:AbortSignal.timeout(20000),
    headers:{'Content-Type':'application/json',...(!pair && {Authorization:'Bearer '+token})},
    body:status?undefined:JSON.stringify(pair ? {code:msg.code} : msg.data)
  }).catch(()=>{throw Error('未连接，请启动桌面服务后重试')})
  const data = await res.json()
  if (!res.ok) throw Error(res.status===401?'配对失效，请重新配对':data.error || '同步失败')
  if (pair){
    if (!data.token) throw Error('请核对配对码')
    await chrome.storage.local.set({token:data.token})
  }
  return status ? data : {ok:true}
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  handle(msg,sender).then(reply,err=>reply({error:err.message}))
  return true
})
