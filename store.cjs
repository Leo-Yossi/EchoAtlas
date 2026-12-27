const {DatabaseSync}=require('node:sqlite')
const {randomUUID,createHash}=require('node:crypto')
const assert=(ok)=>{if(!ok)throw Error('格式不正确，请检查字幕、网址或时间轴')}
function canonical(raw){
 const u=new URL(raw)
 assert(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)
 u.hash=''
 if(/(^|\.)youtube\.com$/.test(u.hostname)&&u.searchParams.has('v'))return 'https://www.youtube.com/watch?v='+encodeURIComponent(u.searchParams.get('v'))
 if(/(^|\.)bilibili\.com$/.test(u.hostname)&&u.pathname.includes('/video/'))return u.origin+u.pathname.replace(/\/$/,'')+'?p='+(Number(u.searchParams.get('p'))||1)
 for(const k of ['t','start','utm_source','utm_medium','utm_campaign'])u.searchParams.delete(k)
 return u.href
}
function parse(raw){
 const cues=[]
 for(const block of raw.replace(/\r/g,'').split(/\n\s*\n/)){
 const lines=block.split('\n'), i=lines.findIndex(l=>l.includes('-->'))
 if(i<0)continue
 const times=lines[i].match(/(?:\d+:)?\d{1,2}:\d{2}[.,]\d+/g)
 if(times?.length!==2)continue
 const [start,end]=times.map(t=>t.replace(',','.').split(':').reduce((s,n)=>s*60+Number(n),0))
 const body=lines.slice(i+1).map(s=>s.replace(/<[^>]*>/g,'').trim()).filter(Boolean)
 const zh=body.filter(l=>/[\u4e00-\u9fff]/.test(l)), en=body.filter(l=>!zh.includes(l))
 if(body.length)cues.push({start,end,text:(en.length?en:body).join(' '),zh:en.length?zh.join(' '):''})
 }
 return cues
}
class Store{
 constructor(file){
 this.db=new DatabaseSync(file)
 this.db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY, title TEXT,scene TEXT,url TEXT,file TEXT,cues TEXT); CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, mediaId TEXT,type TEXT,idx INTEGER,term TEXT,note TEXT,at INTEGER); CREATE INDEX IF NOT EXISTS byMedia ON events(mediaId); CREATE TABLE IF NOT EXISTS devices(hash TEXT PRIMARY KEY)')
 }
 transaction(fn){
 this.db.exec('BEGIN IMMEDIATE')
 try{const result=fn();this.db.exec('COMMIT');return result}catch(e){this.db.exec('ROLLBACK');throw e}
 }
 library(){
 return this.db.prepare('SELECT * FROM media ORDER BY rowid DESC').all().map(({file,...m})=>({...m,cues:JSON.parse(m.cues),src:file?'/media/'+m.id:''}))
 }
 events(){return this.db.prepare('SELECT id,mediaId,type,idx AS "index",term,note,at FROM events ORDER BY id').all()}
 event(mediaId,type,index,term='',note='',start,text){
 if(start!==undefined){
 const cues=JSON.parse(this.db.prepare('SELECT cues FROM media WHERE id=?').get(mediaId).cues)
 if(cues[index]?.start!==start||cues[index]?.text!==text)
 index=cues.findIndex(c=>Math.round(c.start*1000)===Math.round(start*1000)&&c.text===text)
 }
 const row=this.db.prepare('SELECT json_array_length(cues) n FROM media WHERE id=?').get(mediaId)
 assert(row&&Number.isInteger(index)&&index>=0&&index<row.n&&['save','hard','replay','known','dictation','progress'].includes(type))
 assert(typeof term==='string'&&typeof note==='string')
 term=term.slice(0,4000);note=note.slice(0,8000)
 const at=Date.now()
 const {lastInsertRowid:id}=this.db.prepare('INSERT INTO events(mediaId,type,idx,term,note,at) VALUES(?,?,?,?,?,?)').run(mediaId,type,index,term,note,at)
 return {id,mediaId,type,index,term,note,at}
 }
 capture(input,file='',fixed=''){
 let {title,scene,url,cues,index=0,action='import',term}=input
 url=url?canonical(url):''
 assert((file||fixed||url)&&typeof title==='string'&&title.trim()&&Array.isArray(cues)&&cues.length&&cues.length<=20000)
 assert(!url||url.length<8192)
 const id=fixed||createHash('sha256').update(url||file).digest('hex')
 const old=this.db.prepare('SELECT * FROM media WHERE id=?').get(id)
 const prev=old?JSON.parse(old.cues):[]
 const key=c=>Math.round(c.start*1000)+'|'+c.text
 const map=new Map(prev.map(c=>[key(c),c]))
 const keys=cues.map(({start,end,text,zh})=>{
 assert(Number.isFinite(start)&&start>=0&&Number.isFinite(end)&&end>start&&end<604800&&typeof text==='string'&&text.trim()&&text.length<=4000)
 const c={start,end,text:text.trim(),zh:typeof zh==='string'?zh.slice(0,4000):''}
 const k=key(c);c.zh||=map.get(k)?.zh||'';map.set(k,c);return k
 })
 assert(map.size<=20000)
 const merged=[...map.values()].sort((a,b)=>a.start-b.start)
 const positions=new Map(merged.map((c,i)=>[key(c),i]))
 return this.transaction(()=>{
 this.db.prepare('INSERT OR REPLACE INTO media VALUES(?,?,?,?,?,?)').run(id,old?.title||title.slice(0,240),old?.scene||String(scene||'其他').slice(0,40),url,file,JSON.stringify(merged))
 if(prev.some((c,i)=>positions.get(key(c))!==i)){
 const update=this.db.prepare('UPDATE events SET idx=? WHERE id=?')
 for(const e of this.db.prepare('SELECT id,idx FROM events WHERE mediaId=?').all(id))update.run(positions.get(key(prev[e.idx])),e.id)
 }
 if(action!=='import'){
 assert(['save','hard','replay'].includes(action)&&Number.isInteger(index))
 this.event(id,action,positions.get(keys[index]),term)
 }
 return {id}
 })
 }
 status(url){
 const m=url&&this.db.prepare('SELECT * FROM media WHERE url=?').get(canonical(url))
 const result={connected:true,saved:[],hard:[],known:[],title:m?.title||'',position:0}
 if(!m)return result
 const cues=JSON.parse(m.cues),states=new Map(),saved=new Set()
 for(const e of this.db.prepare('SELECT * FROM events WHERE mediaId=? ORDER BY id').all(m.id)){
 const term=e.term||cues[e.idx].text
 if(e.type==='progress')result.position=cues[e.idx].start
 if(e.type==='save')saved.add(term)
 if(['hard','known'].includes(e.type))states.set(term,e.type)
 }
 result.saved=[...saved];for(const [t,s] of states)result[s].push(t)
 return result
 }
}
module.exports={Store,parse,canonical}
