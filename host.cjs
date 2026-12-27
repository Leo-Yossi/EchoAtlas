const fs=require('node:fs'),path=require('node:path'),http=require('node:http')
const {spawn}=require('node:child_process')
const {Store,parse}=require('./store.cjs'),{bridge}=require('./bridge.cjs')
const crypto=require('node:crypto'),readline=require('node:readline')
const input=readline.createInterface({input:process.stdin})
const dir=process.env.ATLAS_TEST_DIR||path.join(process.env.LOCALAPPDATA,'EchoAtlas')
fs.mkdirSync(dir,{recursive:true})
const store=new Store(path.join(dir,'atlas.sqlite'))
if(!store.db.prepare('PRAGMA user_version').get().user_version){
 require('./samples.json').forEach((m,i)=>store.capture(m,path.join(__dirname,'public','sample'+i+'.wav'),'demo'+i))
 store.db.exec('PRAGMA user_version=1')
}
const secret=crypto.randomBytes(32).toString('hex')
let version=0,pairs=0,busy=false
const api=bridge(store,id=>{if(id==='pair')pairs++;else version++})
const choose=kind=>new Promise((resolve,reject)=>{
 if(busy)return reject(Error('请先完成上一个操作'))
 busy=true;input.once('line',line=>{busy=false;resolve(Buffer.from(line,'base64').toString())})
 console.log(kind)
})
async function call(name,...args){
 switch(name){
 case 'state':return {library:store.library().map(m=>({...m,src:m.src?api.prefix+m.id:''})),events:store.events(),devices:store.db.prepare('SELECT count(*) n FROM devices').get().n}
 case 'changes':return [version,pairs]
 case 'event':return store.event(...args)
 case 'pair':return api.issue()
 case 'revoke':api.revoke();return true
 case 'folder':case 'data':spawn('explorer.exe',[name==='data'?dir:path.join(__dirname,'extension')],{windowsHide:true,stdio:'ignore'}).on('error',()=>{});return true
 case 'remove':return store.transaction(()=>{
 store.db.prepare('DELETE FROM events WHERE mediaId=?').run(args[0])
 store.db.prepare('DELETE FROM media WHERE id=?').run(args[0]);return true})
 case 'edit':store.db.prepare('UPDATE media SET title=?,scene=? WHERE id=?').run(args[1],args[2],args[0]);return true
 case 'export':{
 const filePath=await choose('SAVE')
 if(filePath)fs.writeFileSync(filePath,JSON.stringify({library:store.library().map(({src,...m})=>m),events:store.events()},null,2))
 return !!filePath
 }
 case 'import':{
 const file=args[1]?await choose('MEDIA'):''
 if(args[1]&&!file)return
 const sub=await choose('SUB')
 if(!sub)return
 if(fs.statSync(sub).size>12582912)throw Error('字幕超过 12 MB')
 const cues=parse(fs.readFileSync(sub,'utf8'))
 if(!cues.length)throw Error('没有可识别的时间轴，请选择 UTF-8 的 SRT 或 VTT')
 return store.capture({title:path.parse(file||sub).name,scene:args[0],cues},file,file?'':crypto.createHash('sha256').update(sub).digest('hex'))
 }
 }
}
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css'}
let origin,ready=false,lastAlive=Date.now()
const windows=new Set()
const desk=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('X-Frame-Options','DENY')
 res.setHeader('X-Content-Type-Options','nosniff')
 const end=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data??null))}
 try{
 if('http://'+req.headers.host!==origin)return end(403)
 if(req.url==='/favicon.ico'){res.writeHead(204);return res.end()}
 if(req.method==='GET'){
 const file=req.url==='/'?'index.html':req.url.slice(1)
 const type=mime[path.extname(file)]
 if(!type||!/^[a-z]+\.(js|css|html)$/.test(file))return end(404)
 const body=fs.readFileSync(path.join(__dirname,'public',file))
 res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});return res.end(body)
 }
 if(req.url!=='/rpc'||req.method!=='POST'||req.headers.origin!==origin||req.headers.authorization!=='Bearer '+secret)return end(403)
 ready=true
 if(req.headers['x-atlas-window']==='open'){
   req.resume()
   res.writeHead(200,{'Content-Type':'text/plain'})
   res.write('open\n')
   windows.add(res)
   res.on('close',()=>{windows.delete(res);lastAlive=Date.now()})
   return
 }
 let data=''
 req.setEncoding('utf8')
 for await(const chunk of req){data+=chunk;if(data.length>150000)return end(413)}
 end(200,await call(...JSON.parse(data)))
 }catch(e){end(400,e.message)}
})
function quit(message){
 store.db.close()
 if(message)process.stderr.write(message+'\n')
 process.exit(message?1:0)
}
input.on('close',()=>quit())
api.server.on('error',()=>quit('请检查 EchoAtlas 是否已打开，端口 18376 被占用。'))
api.server.listen(18376,'127.0.0.1',()=>desk.listen(0,'127.0.0.1',()=>{
 origin='http://127.0.0.1:'+desk.address().port
 const options=[path.join(process.env['ProgramFiles(x86)'],'Microsoft/Edge/Application/msedge.exe'),path.join(process.env.ProgramFiles,'Google/Chrome/Application/chrome.exe')]
 if(process.env.ATLAS_TEST_DIR){
 fs.writeFileSync(path.join(dir,'endpoint'),origin+'/#'+secret)
 return
 }
 let fallback=false
 const log=msg=>{try{fs.appendFileSync(path.join(dir,'startup.log'),new Date().toISOString()+' '+msg+'\n')}catch{}}
 log('starting')
 desk.on('request',req=>{
  if(req.headers.authorization==='Bearer '+secret){
   if(!fallbackLogged)log('connected')
   fallbackLogged=true
   lastAlive=Date.now()
  }else if(req.url==='/')log('page requested')
 })
 let fallbackLogged=false
 setInterval(()=>{
  for(const w of windows)if(!w.destroyed&&!w.writableNeedDrain)w.write('.\n')
  if(!busy&&!windows.size&&Date.now()-lastAlive>180000)quit()
 },15000)
 function openDefault(){
  if(fallback||ready)return
  fallback=true
  log('default browser')
  console.log('OPEN '+origin+'/#'+secret)
 }
 const browser=options.find(b=>fs.existsSync(b))
 if(process.env.ECHOATLAS_BROWSER==='default'||!browser)return openDefault()
 const child=spawn(browser,['--app='+origin+'/#'+secret,'--window-size=1320,880'],{stdio:'ignore'})
 child.on('error',openDefault)
 child.unref()
 setTimeout(openDefault,10000)
}))
