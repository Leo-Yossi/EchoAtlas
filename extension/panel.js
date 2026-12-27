;(function(){
  if(globalThis.echoClose) return globalThis.echoClose()
  const {source,parse,cue,index}=globalThis.echoCore
  const url=source(location.href)
  const title=()=>document.title.trim().replace(/^\(\d+\)\s+/,'')||location.hostname
  const v=[...document.querySelectorAll('video,audio')].sort((a,b)=>
    Number(a.paused)-Number(b.paused)||b.clientWidth-a.clientWidth)[0]
  if(!v)return alert('EchoAtlas · 请先播放视频，暂不支持跨域嵌入播放器')
  const host=document.createElement('div')
  host.style.cssText='all:initial;position:fixed;top:5vh;right:12px;z-index:2147483647'
  const dom=host.attachShadow({mode:'closed'})
  document.documentElement.append(host)
  dom.innerHTML=`<style>
  section{font:14px/1.6 system-ui;width:min(314px,84vw);padding:16px;max-height:84vh;overflow:auto;color:#18483c;background:#fcfbf6;box-shadow:0 8px 48px #11221e44;border-radius:20px;border:1px solid #edece3}
  div{display:flex;align-items:center;gap:6px;margin:9px 0;flex-wrap:wrap}
  strong{margin-right:auto;font-size:17px}
  button,input,select,label{background:#fff;border:1px solid #d7dfda;border-radius:9px;padding:6px 9px;cursor:pointer;font:inherit;color:inherit}
  input{min-width:0;flex:1}
  button:hover,label:hover{background:#e0ebe3}
  .on,#save,#sync{background:#185846;color:white}
  article{font-size:19px;border-radius:12px;background:#eaf1ed;padding:14px;max-height:145px;overflow:auto;overflow-wrap:anywhere}
  span{cursor:pointer}span:hover{color:#bb511c;text-decoration:underline}
  aside{font-size:12px;overflow-wrap:anywhere;color:#9b471b}
  </style><section>
  <div><strong>EchoAtlas</strong><button id="side">换边</button><button id="close">关闭</button></div>
  <div><select id="scene">${'日常 职场 旅行 影视 新闻 科技 其他'.split(' ').map(s=>'<option>'+s+'</option>').join('')}</select>
  <label>导入字幕<input id="file" type="file" accept=".vtt,.srt" hidden></label><button id="sync">同步字幕</button></div>
  <small id="info"></small><article></article>
  <div><button id="prev">‹</button><button id="play">重听</button><button id="next">›</button>
  <button id="loop">循环</button><button id="hide">盲听</button>
  <select id="rate"><option>1</option><option>0.5</option><option>0.75</option><option>1.25</option><option>1.5</option></select></div>
  <div><input id="term" placeholder="点词或输入语块"><button id="hard">没听清</button><button id="save">收藏</button></div>
  <label><input id="log" type="checkbox"> 同步重听记录与对应字幕</label>
  <div><button id="read">读取桌面记录</button><button id="resume" disabled>继续学习</button></div>
  <aside id="stats"></aside><aside id="msg"></aside>
  </section>`
  const $=id=>dom.getElementById(id)
  const captions='.ytp-caption-segment,.bpx-player-subtitle-panel-text,.bilibili-player-video-subtitle .subtitle-item,.bpx-player-subtitle-panel .subtitle-item'
  const mask=document.createElement('style')
  const bili=/(^|\.)bilibili\.com$/.test(location.hostname)
  const marked='data-echoatlas-caption'
  function visibleCaption(){
    if(!bili)return [...document.querySelectorAll(captions)].map(n=>n.textContent.trim()).join(' ')
    const box=v.getBoundingClientRect()
    const player=v.closest('#bilibili-player,.bpx-player-container,.bpx-player,.bpx-player-primary-area')||v.parentElement
    const area=player.closest('#bilibili-player,.bpx-player-container')||player
    const lines=[]
    for(const el of area.querySelectorAll('[class*="subtitle" i], [class*="subtitle" i] span, [class*="subtitle" i] p, [class*="subtitle" i] div')){
      if(el.closest('button,[role="button"],[class*="control"],[class*="setting"],[class*="menu"]'))continue
      const text=(el.innerText||el.textContent).trim().replace(/\s+/g,' ')
      if(!text||text.length>600||/^(English|关闭|字幕|中文|双语字幕|字幕设置)$/i.test(text))continue
      const r=el.getBoundingClientRect()
      if(!r.width||!r.height||r.height>box.height*.5||r.top<box.top-3||r.bottom>box.bottom+3||r.right<box.left||r.left>box.right)continue
      if(getComputedStyle(el).visibility!=='visible')continue
      lines.push({el,text,y:r.top,x:r.left})
    }
    const pieces=lines.filter(l=>!lines.some(other=>other!==l&&l.el.contains(other.el))).sort((a,b)=>a.y-b.y||a.x-b.x)
    for(const {el} of pieces)if(!el.hasAttribute(marked))el.setAttribute(marked,'')
    return [...new Set(pieces.map(p=>p.text))].join(' ')
  }
  const say=text=>$('msg').textContent=text
  const speed=v.playbackRate
  let cues=[], mode='屏显估时', current=-1, loop=null, hide=false, last='', trackSize=0, closed=false
  let saved=new Set(),hard=new Set(),known=new Set()
  function render(){
    const el=dom.querySelector('article')
    el.replaceChildren()
    const c=cues[current]
    if(hide||!c){el.textContent=hide?'先听声音，再点「对照」':'请打开英文字幕或导入 SRT / VTT';return}
    for(const part of c.text.split(/([a-z]+(?:['’-][a-z]+)*)/ig)){
      if(!/[a-z]/i.test(part)){el.append(part);continue}
      const w=document.createElement('span')
      w.textContent=part
      const key=part.toLowerCase()
      if(hard.has(key))w.style.color='#ba4c16'
      else if(saved.has(key))w.style.textDecoration='underline'
      else if(known.has(key))w.style.color='#789389'
      w.onclick=()=>{v.pause();$('term').value=part}
      el.append(w)
    }
    if(c.zh)el.append(document.createElement('br'),c.zh)
  }
  let settleUntil=0
  function seek(){settleUntil=performance.now()+400;last=''}
  v.addEventListener('seeking',seek)
  v.addEventListener('seeked',seek)
  function tick(){
    if(closed || source(location.href)!==url || !v.isConnected)return close()
    const t=v.currentTime
    if(loop && t>=loop.end&&!v.seeking)v.currentTime=loop.start
    if(mode!=='导入'){
      const tr=[...v.textTracks].filter(a=>['captions','subtitles'].includes(a.kind)&&a.cues?.length)
        .sort((a,b)=>Number(b.language.startsWith('en'))-Number(a.language.startsWith('en')))[0]
      if(tr && tr.cues.length!==trackSize){
        trackSize=tr.cues.length
        cues=Array.from(tr.cues,c=>cue(c.startTime,c.endTime,c.text||'')).filter(c=>c.text&&isFinite(c.end))
        mode='原生轨';current=-1
      }
    }
    if(mode==='屏显估时'&&!loop&&!v.seeking&&performance.now()>=settleUntil){
      const raw=globalThis.echoCore.screenText(visibleCaption())
      if(raw && raw!==last){
        const p=cues[index(cues,t)]
        const repeat=cues.some(c=>c.text===raw&&t>=c.start-.5&&t<=c.end+.7)
        if(!repeat){
          if(p&&p.end>t&&t>p.start)p.end=t
          cues.push(cue(Math.max(0,t-(cues.length ? .1 : 2)),t+4,raw))
          cues.sort((a,b)=>a.start-b.start)
          current=-1
        }
      }
      last=raw
    }
    const i=index(cues,v.currentTime+.02)
    if(i!==current){current=i;$('term').value='';render()}
    $('info').textContent=mode+' · '+(i+1)+' / '+cues.length+' 句 · '+Math.floor(t)+' 秒'
  }
  function play(i){
    const c=cues[i]
    if(!c)return say('没有对应字幕')
    if(loop)loop=c
    v.currentTime=c.start
    v.play().catch(()=>say('请手动播放'))
  }
  $('play').onclick=()=>{
    const i=Math.max(0,current)
    play(i)
    if(cues[i]&&$('log').checked)request({data:{url,title:title(),scene:$('scene').value,cues:[cues[i]],action:'replay',index:0,term:$('term').value.trim()}},()=>say('已同步重听'))
  }
  $('prev').onclick=()=>play(current-1)
  $('next').onclick=()=>play(current+1)
  $('loop').onclick=()=>{
    loop=loop?null:cues[current]
    $('loop').classList.toggle('on',!!loop)
    if(loop)play(current)
  }
  $('hide').onclick=()=>{
    hide=!hide
    $('hide').textContent=hide?'对照':'盲听'
    mask.textContent=captions+',['+marked+']{opacity:0!important}video::cue{color:transparent!important;background:transparent!important}'
    if(hide)document.documentElement.append(mask)
    else mask.remove()
    render()
  }
  $('file').onchange=async e=>{
    const file=e.target.files[0]
    if(!file)return
    const list=parse(await file.text())
    if(!list.length)return say('未找到字幕，请使用 UTF-8 SRT / VTT')
    cues=list;mode='导入';current=-1;loop=null;$('loop').classList.remove('on')
    render();tick();say('字幕已载入，点击同步写入桌面库')
  }
  $('rate').onchange=e=>v.playbackRate=Number(e.target.value)
  $('side').onclick=()=>{
    const left=host.style.right==='12px'
    host.style.left=left?'12px':'auto';host.style.right=left?'auto':'12px'
  }
  async function request(payload,done){
    if(source(location.href)!==url)return close()
    say('正在连接…')
    try{
      const res=await chrome.runtime.sendMessage(payload)
      if(res.error)throw Error(res.error)
      done(res)
    }catch(err){say(err.message)}
  }
  for(const [id,action] of [['save','save'],['hard','hard'],['sync','import']]){
    $(id).onclick=()=>{
      if(!cues.length||current<0&&action!=='import')return say('请先播放到字幕出现')
      const data={url,title:title(),scene:$('scene').value,cues,action,index:Math.max(current,0),term:$('term').value.trim()}
      if(cues.length>20000||new Blob([JSON.stringify(data)]).size>12000000)return say('请分段导入，最多两万句、12 MB')
      request({data},()=>say('已写入桌面库'))
    }
  }
  $('read').onclick=()=>request({status:url},res=>{
    const keys=a=>new Set((a||[]).map(t=>t.toLowerCase()))
    saved=keys(res.saved);known=keys(res.known);hard=keys(res.hard)
    $('stats').textContent='收藏 '+saved.size+' · 掌握 '+known.size+' · 薄弱 '+hard.size+'  '+[...hard].slice(0,6).join(' / ')
    $('resume').disabled=!(res.position>=0&&res.title)
    $('resume').onclick=()=>{loop=null;$('loop').classList.remove('on');v.currentTime=res.position;v.play().catch(()=>say('请手动播放'))}
    say(res.title?'桌面进度 '+Math.floor(res.position||0)+' 秒':'桌面尚未记录本视频')
    render()
  })
  function close(){
    v.removeEventListener('seeking',seek)
    v.removeEventListener('seeked',seek)
    if(bili)document.querySelectorAll('['+marked+']').forEach(el=>el.removeAttribute(marked))
    closed=true;clearInterval(timer);mask.remove();host.remove();globalThis.echoClose=null
    if(v.isConnected)v.playbackRate=speed
  }
  const timer=setInterval(tick,150)
  $('close').onclick=globalThis.echoClose=close
  render();tick()
})()
