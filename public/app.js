import {studio} from './studio.js'
import {insights,schedule} from './insights.js'
const $=s=>document.querySelector(s), root=$('#root'), dialog=$('dialog'), call=window.atlas.call
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const names={home:'学习库',corpus:'语料探索',review:'今日复习',profile:'学习画像'}
let state,mode='home',cleanup,timer,search='',scene='',current,pending=false
const scenes=()=>[...new Set(['日常','职场','旅行','影视','新闻','科技','其他',...state.library.map(m=>m.scene)])]
const options=()=>scenes().map(s=>'<option>'+esc(s)+'</option>').join('')
function toast(msg){clearTimeout(timer);$('#toast').textContent=msg;$('#toast').hidden=false;timer=setTimeout(()=>$('#toast').hidden=true,3200)}
function modal(html){$('#body').innerHTML=html;if(!dialog.open)dialog.showModal()}
$('#close').onclick=()=>dialog.close()
async function refresh(){state=await call('state');pending=false}
async function event(id,type,i,term='',note=''){
 const cue=state.library.find(m=>m.id===id).cues[i]
 const e=await call('event',id,type,i,term,note,cue.start,cue.text)
 state.events.push(e)
 return e
}
async function go(page,id,index,query=''){
 cleanup?.();cleanup=null
 if(pending)await refresh()
 mode=page;current=id
 window.scrollTo(0,0)
 const {library,events}=state
 const m=library.find(x=>x.id===id)
 $('h1').textContent=names[page]||m?.title||'精听'
 $('nav').innerHTML=Object.entries(names).map(([k,v],i)=>'<button data-page="'+k+'" class="'+((k===page||page==='play'&&k==='home')?'on':'')+'">'+['▤','◎','↻','◴'][i]+'　'+v+(i===2?'  '+schedule(library,events).filter(c=>c.due<=Date.now()).length:'')+'</button>').join('')
 $('nav').onclick=e=>{if(e.target.dataset.page)go(e.target.dataset.page)}
 root.replaceChildren()
 if(page==='home')return home()
 if(page==='play'&&m){
 cleanup=studio(root,m,{event:(...a)=>event(id,...a),index:index??last(m),lookup:q=>go('corpus',null,null,q),toast})
 return
 }
 cleanup=insights(root,page,{library,events,event,query,toast,open:(id,i)=>go('play',id,i)})
}
function last(m){return state.events.findLast(e=>e.mediaId===m.id&&e.type==='progress')?.index??0}
function home(){
 const {library,events}=state
 const recent=events.findLast(e=>e.type==='progress')
 const m=library.find(x=>x.id===recent?.mediaId)||library[0]
 root.innerHTML=(m?'<section class="hero"><div class="disc"></div><small>'+(recent?'继续上次精听':'开始精听')+'　/　'+esc(m.scene)+'</small><h2>'+esc(m.title)+'</h2><p>第 '+(last(m)+1)+' 句，共 '+m.cues.length+' 句　·　'+(m.id.startsWith('demo')?'合成音示范课':m.src?'本地音视频':'字幕练习')+'</p><button>▶　'+(recent?'继续精听':'进入精听')+'</button></section>':'')+
 '<div class="tools"><h2>全部素材　<small>'+library.length+'</small></h2><input placeholder="搜索标题或英文原句" type="search"><select><option value="">全部场景</option>'+options()+'</select></div><section id="items"></section>'
 if(m)$('.hero button').onclick=()=>go('play',m.id)
 const input=$('.tools input'),filter=$('.tools select')
 input.value=search;filter.value=scene
 function draw(){
 search=input.value;scene=filter.value
 const q=search.trim().toLowerCase(),items=$('#items')
 items.replaceChildren()
 for(const x of library){
 if(scene&&x.scene!==scene)continue
 const hit=q?x.cues.findIndex(c=>c.text.toLowerCase().includes(q)):-1
 if(hit<0&&!x.title.toLowerCase().includes(q))continue
 const row=document.createElement('div');row.className='item'
 row.innerHTML='<button class="cover" aria-label="精听">▶</button><button class="title"><b>'+esc(x.title)+'</b><small>'+esc(hit>=0?x.cues[hit].text:x.scene+'　·　'+x.cues.length+' 句　·　'+(x.id.startsWith('demo')?'示范课 / 合成音':x.url?'网页字幕':x.src?'本地媒体':'本地字幕'))+'</small></button><small>第 '+(last(x)+1)+' 句</small><button class="more" aria-label="编辑素材">•••</button>'
 row.onclick=e=>e.target.closest('.more')?edit(x):go('play',x.id,hit>=0?hit:undefined)
 items.append(row)
 }
 if(!items.children.length)items.innerHTML='<div class="empty">没有匹配素材，试试清空搜索或导入新字幕。</div>'
 }
 filter.onchange=input.oninput=draw;draw()
}
function edit(m){
 modal('<h2>编辑素材</h2><input maxlength="180"><select>'+options()+'</select><div class="flex"><button class="primary">保存</button><button class="danger">移除素材</button></div>')
 $('#body input').value=m.title;$('#body select').value=m.scene
 $('#body .primary').onclick=async()=>{const title=$('#body input').value.trim();if(title){await call('edit',m.id,title,$('#body select').value);dialog.close();await refresh();go('home')}}
 $('#body .danger').onclick=async()=>{if(confirm('移除这条素材及对应学习记录？原始文件将保留。')){await call('remove',m.id);dialog.close();await refresh();go('home')}}
}
$('#add').onclick=()=>{
 modal('<h2>导入本地素材</h2><p>选择场景，再依次选择音视频和 UTF-8 编码的 SRT / VTT 字幕。媒体保留在原路径，请勿移动。</p><select>'+options()+'</select><div class="flex"><button class="primary">音视频 + 字幕</button><button id="sub">仅导入字幕</button></div>')
 for(const b of document.querySelectorAll('#body button'))b.onclick=async()=>{
 const s=$('#body select').value;dialog.close()
 try{const result=await call('import',s,b.id!=='sub');if(result){await refresh();go('play',result.id)}}catch(e){toast(e.message)}
 }
}
$('#pair').onclick=async()=>{
 const code=await call('pair')
 modal('<h2>连接浏览器</h2><p>在 Chrome 或 Edge 扩展管理页开启开发者模式，选择「加载已解压的扩展程序」，选中 extension 文件夹。</p><button id="folder">打开插件目录 ↗</button><p>点击浏览器工具栏里的 EchoAtlas，输入下方一次性配对码。有效期 5 分钟。</p><div class="code">'+code+'</div><p>已配对 '+state.devices+' 个浏览器。在视频页开启英文字幕，再点击插件开启网页精听。</p><div class="flex"><button id="again">刷新配对码</button><button id="revoke" class="danger">撤销全部配对</button></div>')
 $('#folder').onclick=()=>call('folder');$('#again').onclick=$('#pair').onclick
 $('#revoke').onclick=async()=>{if(confirm('撤销所有浏览器的连接？')){await call('revoke');state.devices=0;dialog.close();toast('已撤销全部配对')}}
}
$('#manage').onclick=()=>{
 modal('<h2>本机数据</h2><p>字幕与个人记录分表保存在本机 SQLite。导出的 JSON 包含字幕、来源链接与听写内容，不包含媒体或配对凭据。</p><div class="flex"><button id="export">导出学习记录</button><button id="data">打开数据目录</button></div>')
 $('#data').onclick=()=>call('data');$('#export').onclick=async()=>{dialog.close();if(await call('export'))toast('学习记录已导出')}
}
window.atlas.changed(async id=>{
 if(id==='pair'){state.devices++;dialog.close();toast('浏览器配对成功');return}
 pending=true
 if(mode==='home'&&!dialog.open){await refresh();home()}
 toast('已收到浏览器素材，学习库已更新')
})
await refresh();go('home')
