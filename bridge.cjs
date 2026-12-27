const http=require('node:http'),fs=require('node:fs'),path=require('node:path')
const {randomBytes,randomInt,createHash}=require('node:crypto')
const hash=s=>createHash('sha256').update(s).digest('hex')
const mime={'.mp4':'video/mp4','.webm':'video/webm','.mp3':'audio/mpeg','.m4a':'audio/mp4','.wav':'audio/wav','.ogg':'audio/ogg'}
function bridge(store,refresh,port=18376){
 const secret=randomBytes(24).toString('hex')
 let code,expires=0,fails=0
 const issue=()=>{code=String(randomInt(100000,1000000));expires=Date.now()+300000;fails=0;return code}
 const revoke=()=>{expires=0;store.db.exec('DELETE FROM devices')}
 const server=http.createServer(async(req,res)=>{
 const send=(status,obj)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(obj))}
 try{
 const host='127.0.0.1:'+port
 if(req.headers.host!==host)return send(403,{})
 const u=new URL(req.url,'http://'+host)
 if(u.pathname.startsWith('/'+secret+'/')){
 const id=u.pathname.split('/')[2]
 const file=store.db.prepare('SELECT file FROM media WHERE id=?').get(id)?.file
 if(!file||!fs.existsSync(file))return send(404,{})
 const size=fs.statSync(file).size
 const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
 const start=Number(range?.[1]||0),end=Math.min(size-1,Number(range?.[2]||size-1))
 if(start>end)return send(416,{})
 res.writeHead(range?206:200,{'Content-Type':mime[path.extname(file).toLowerCase()]||'application/octet-stream','Content-Length':end-start+1,'Accept-Ranges':'bytes',...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+size}:{})})
 if(req.method==='HEAD')return res.end()
 const stream=fs.createReadStream(file,{start,end})
 res.on('close',()=>stream.destroy());stream.on('error',()=>res.destroy()).pipe(res);return
 }
 if(req.headers.origin&&!/^chrome-extension:\/\/[a-p]{32}$/.test(req.headers.origin))return send(403,{})
 const pair=u.pathname==='/api/pair'
 if(!pair){
 const token=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'')?.[1]
 if(!token||!store.db.prepare('SELECT 1 FROM devices WHERE hash=?').get(hash(token)))return send(401,{})
 }
 if(req.method==='GET'&&u.pathname==='/api/status')return send(200,store.status(u.searchParams.get('url')))
 if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return send(400,{})
 let bytes=0,parts=[]
 for await(const part of req){if((bytes+=part.length)>(pair?1024:12582912))return send(413,{error:'数据过大，请分段导入'});parts.push(part)}
 const body=JSON.parse(Buffer.concat(parts).toString())
 if(pair){
 if(Date.now()>=expires||fails++>=6||String(body.code)!==code)return send(403,{error:'配对码无效，请在桌面刷新'})
 expires=0
 const token=randomBytes(32).toString('hex')
 store.db.prepare('INSERT INTO devices VALUES(?)').run(hash(token))
 send(200,{token});refresh('pair');return
 }
 if(u.pathname!=='/api/capture'||!body.url)return send(400,{})
 const result=store.capture(body)
 send(200,result);refresh(result.id)
 }catch{if(!res.headersSent)send(400,{error:'无法导入，请检查字幕和时间轴'})}
 })
 return {server,issue,revoke,prefix:'http://127.0.0.1:'+port+'/'+secret+'/'}
}
module.exports={bridge}
