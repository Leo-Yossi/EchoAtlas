const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const net = require('node:net')
const {once} = require('node:events')
const {Store, canonical, parse} = require('../store.cjs')
const {bridge} = require('../bridge.cjs')

const beginning = {start:0,end:1,text:'Hello.',zh:''}
const later = {start:3,end:5,text:'Pick it up.',zh:'拿起来。'}
const capture = {
  title:'Lesson',scene:'日常',url:'https://www.youtube.com/watch?v=fixture&t=3',
  cues:[later],action:'save',term:'pick it up',index:0
}
function db(t){
  const store = new Store(':memory:')
  t.after(()=>store.db.close())
  return store
}
test('SRT and WebVTT match the same bilingual cue',()=>{
  assert.deepEqual(parse('1\r\n00:00:03,000 --> 00:00:05,000\r\n<i>Pick it up.</i>\r\n拿起来。\r\n'),[later])
  assert.deepEqual(parse('WEBVTT\n\n03:03.000 --> 03:05.000 align:start\nPick it up.\n拿起来。'),[{...later,start:183,end:185}])
})
test('video IDs ignore time but preserve Bilibili part numbers',()=>{
  assert.equal(canonical(capture.url),'https://www.youtube.com/watch?v=fixture')
  const url='https://www.bilibili.com/video/BVfixture/'
  assert.equal(canonical(url),canonical(url+'?p=1&t=42'))
  assert.notEqual(canonical(url),canonical(url+'?p=2'))
})
test('merging earlier cues remaps old events and preserves translations', t=>{
  const store=db(t)
  const {id}=store.capture(capture)
  store.event(id,'progress',0)
  store.capture({...capture,url:canonical(capture.url),cues:[beginning,{...later,zh:''}],action:'hard',term:''})
  assert.equal(store.library().length,1)
  assert.deepEqual(store.library()[0].cues,[beginning,later])
  assert.deepEqual(store.events().map(e=>e.index),[1,1,0])
  const state=store.status(capture.url)
  assert.equal(state.position,3)
  assert.deepEqual(state.saved,['pick it up'])
  assert.deepEqual(state.hard,['Hello.'])
  store.event(id,'known',0)
  assert.deepEqual(store.status(capture.url).known,['Hello.'])
  assert.deepEqual(store.status(capture.url).hard,[])
})
test('failed event insertion rolls back merged cues and indices', t=>{
  const store=db(t)
  store.capture(capture)
  assert.throws(()=>store.capture({...capture,cues:[beginning],index:4}))
  assert.deepEqual(store.library()[0].cues,[later])
  assert.deepEqual(store.events().map(e=>e.index),[0])
})
async function local(t){
  const store=db(t)
  const probe=net.createServer().listen(0,'127.0.0.1')
  await once(probe,'listening')
  const {port}=probe.address()
  await new Promise(resolve=>probe.close(resolve))
  assert.notEqual(port,18376)
  const updates=[]
  const api=bridge(store,id=>updates.push(id),port)
  api.server.listen(port,'127.0.0.1')
  await once(api.server,'listening')
  t.after(()=>new Promise(resolve=>api.server.close(resolve)))
  return {store,api,updates,base:'http://127.0.0.1:'+port}
}
test('pair, capture, check status, and revoke on a temporary loopback port',async t=>{
  const {api,updates,base}=await local(t)
  const post=(endpoint,data,token)=>fetch(base+'/api/'+endpoint,{
    method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},
    body:JSON.stringify(data)
  })
  const code=api.issue()
  const paired=await post('pair',{code})
  assert.equal(paired.status,200)
  const {token}=await paired.json()
  assert.ok(token)
  const result=await post('capture',capture,token)
  assert.equal(result.status,200)
  const {id}=await result.json()
  assert.deepEqual(updates,['pair',id])
  const status=()=>fetch(base+'/api/status?url='+encodeURIComponent(capture.url),{headers:{authorization:'Bearer '+token}})
  assert.deepEqual((await (await status()).json()).saved,['pick it up'])
  api.revoke()
  assert.equal((await status()).status,401)
})
test('media HEAD and byte range allow playback without exposing local path',async t=>{
  const {api,store}=await local(t)
  const file=path.resolve(__dirname,'../public/sample0.wav')
  const {id}=store.capture({title:'test',cues:[beginning]},file)
  assert.ok(!('file' in store.library()[0]))
  const head=await fetch(api.prefix+id,{method:'HEAD'})
  assert.equal(head.headers.get('content-type'),'audio/wav')
  const res=await fetch(api.prefix+id,{headers:{range:'bytes=0-3'}})
  assert.equal(res.status,206)
  assert.equal(await res.text(),'RIFF')
})
test('a stale player resolves the original timestamp after insert',t=>{
 const s=db(t), {id}=s.capture(capture)
 s.capture({...capture,cues:[beginning],action:'import'})
 assert.equal(s.event(id,'known',0,'','',later.start,later.text).index,1)
})
