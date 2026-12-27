const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
test('Bilibili line breaks and repeated seeks during looping',()=>{
 const nodes={},labels=[]
 function element(){return {style:{},classList:{toggle(){}},append(){},replaceChildren(){},attachShadow(){return dom}}}
 const dom={getElementById:id=>nodes[id]??=element(),querySelector:()=>element()}
 const line={innerText:'tooth and jaw size\nbasically',closest:()=>null,getBoundingClientRect:()=>({width:200,height:50,top:320,bottom:370,left:30,right:230}),hasAttribute:()=>true}
 const area={closest:()=>null,querySelectorAll:()=>[line]}
 const v={textTracks:[],currentTime:142,isConnected:true,closest:()=>area,getBoundingClientRect:()=>({height:400,top:0,bottom:400,left:0,right:600}),addEventListener(){},play:async()=>{}}
 let tick
 const ctx=vm.createContext({URL,location:new URL('https://www.bilibili.com/video/BV1/'),document:{querySelectorAll:()=>[v],documentElement:element(),createElement:()=>{let e=element();labels.push(e);return e}},performance:{now:()=>1000},getComputedStyle:()=>({visibility:'visible'}),setInterval:f=>{tick=f}})
 for(const file of ['core','panel'])vm.runInContext(fs.readFileSync('extension/'+file+'.js','utf8'),ctx)
 assert.ok(labels.some(e=>e.textContent==='basically'))
 nodes.loop.onclick()
 for(let i=0;i<20;i++){
   line.innerText=i%2?'old subtitle':'next subtitle'
   v.currentTime=147
   tick()
   assert.equal(v.currentTime,140)
   assert.match(nodes.info.textContent,/1 \/ 1 /)
 }
 nodes.loop.onclick()
 v.currentTime=148
 tick()
 assert.match(nodes.info.textContent,/2 \/ 2 /)
})
