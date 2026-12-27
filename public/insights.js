// Shared statistics depend only on transcripts. Personal schedules use the event log.
const tokens = s => String(s ?? '').toLowerCase().replaceAll('’', "'").match(/[a-z]+(?:'[a-z]+)*/g) || []
const normalize = s => tokens(s).join(' ')
const esc = s => String(s ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const sceneOf = m => m.scene || '未分类'
const reductions = new Map([
  ['going to','gonna'],['want to','wanna'],['got to','gotta'],['have to','hafta'],
  ['let me','lemme'],['give me','gimme'],['kind of','kinda'],['out of','outta'],
  ['did you','didja'],['would you','wouldja'],['could you','couldja'],['do you','d’you'],
  ['should have','should’ve'],['could have','could’ve'],['a lot of','a lotta']
])
const markers = new Set('actually|anyway|basically|but|because|however|so|well|then|i mean|you know|for example|by the way|in fact|even though|as a result|on the other hand'.split('|'))

export function corpus(library, scene='', category=0) {
  const docs = new Set(), rows = new Map()
  let total = 0, lines = 0
  for (const m of library) {
    if (scene && sceneOf(m)!==scene) continue
    const transcript = m.cues.map(c=>normalize(c.text)).join(' ').trim()
    if (!transcript || docs.has(transcript)) continue
    docs.add(transcript)
    m.cues.forEach((cue,index)=>{
      const words = tokens(cue.text)
      total += words.length
      lines += +!!words.length
      for(let i=0;i<words.length;i++){
        const min = category===1 ? 2 : 1
        const max = [1,3,4,3][category]
        for(let n=min;n<=max && i+n<=words.length;n++){
          const term = words.slice(i,i+n).join(' ')
          if(category===2 && !markers.has(term) || category===3 && !reductions.has(term)) continue
          if(!rows.has(term)) rows.set(term,{term,count:0,ref:{m,index},sources:new Set()})
          const row=rows.get(term)
          row.count++
          row.sources.add(m.id)
        }
      }
    })
  }
  const list=[...rows.values()].sort((a,b)=>b.count-a.count || b.sources.size-a.sources.size || a.term.localeCompare(b.term))
  return {list,total,lines,size:docs.size}
}

export function occurrences(library, term) {
  const key=' '+normalize(term)+' ', hits=[]
  if (!key.trim()) return hits
  for(const m of library) m.cues.forEach((cue,index)=>{
    if((' '+normalize(cue.text)+' ').includes(key)) hits.push({m,index})
  })
  return hits
}

export function schedule(library,events) {
  const media = new Map(library.map(m=>[m.id,m])), cards=new Map()
  for (const e of events) {
    const m=media.get(e.mediaId), index=e.index, cue=m?.cues[index]
    if(!cue || !['save','hard','known','replay','dictation'].includes(e.type)) continue
    const term=normalize(e.term), key=term || JSON.stringify([m.id,index])
    const card=cards.get(key) || {term,m,index,level:0,replay:0,hard:0,due:Infinity}
    cards.set(key,card)
    if(e.type==='replay') {
      card.replay++
      if(card.replay===3 && !card.level) card.due=0
    } else if(e.type==='known'){
      card.level=Math.min(6,card.level+1)
      card.due=Number(e.at)+86400000*[0,1,3,7,14,30,90][card.level]
    } else if(e.type==='dictation'){
      card.note=e.note
    } else {
      card.m=m
      card.index=index
      card.hard+=+(e.type==='hard')
      card.level=0
      card.due=0
    }
  }
  return [...cards.values()].filter(c=>isFinite(c.due)).sort((a,b)=>a.due-b.due || b.hard-a.hard || b.replay-a.replay)
}

export function insights(root,mode,ctx) {
  const host=document.createElement('section')
  host.className='insights'
  root.replaceChildren(host)
  const {library}=ctx, events=ctx.events.slice()
  const scenes=[...new Set(library.map(sceneOf))]
  let scene='', category=0, q=normalize(ctx.query), limit=25, all=false, turn=0, show=false
  let cache, key, busy=false, speaking=false
  const stop=()=>{if(speaking) window.speechSynthesis?.cancel(); speaking=false}
  const actions=[]
  const btn=(name,fn,cls='')=>`<button type="button" class="${cls}" data-act="${actions.push(fn)-1}">${esc(name)}</button>`
  host.onclick=e=>{
    const b=e.target.closest('button[data-act]')
    if(b && !busy) actions[Number(b.dataset.act)]?.()
  }
  const change=fn=>()=>{fn(); render()}
  const write=(r,type,term='')=>async()=>{
    busy=true
    try {
      const event=await ctx.event(r.m.id,type,r.index,term)
      events.push(event || {mediaId:r.m.id,type,index:r.index,term,at:Date.now()})
      if(mode==='review') skipped.set(cardKey({m:r.m,index:r.index,term}),++serial)
      if(type==='save') ctx.toast('已加入复习')
      turn=0
      show=false
      if(host.parentNode) render()
    } catch(err){ctx.toast(err.message || '保存失败')}
    finally{busy=false}
  }
  const open=r=>btn('原句精听 ↗',()=>ctx.open(r.m.id,r.index))
  const stats=items=>'<div class="ia-stats">'+items.map(([k,v])=>`<div>${esc(k)}<strong>${esc(v)}</strong></div>`).join('')+'</div>'
  const line=r=>{
    const c=r.m.cues[r.index], t=Math.floor(c.start||0)
    return `<div class="ia-row"><div class="ia-grow"><small>${esc(r.m.title)} · ${esc(sceneOf(r.m))} · ${Math.floor(t/60)}:${String(t%60).padStart(2,'0')}</small><div>${esc(c.text)}</div>${c.zh?`<small>${esc(c.zh)}</small>`:''}</div>${open(r)}</div>`
  }
  function browse(){
    if(key!==JSON.stringify([scene,category])) {
      key=JSON.stringify([scene,category])
      cache=corpus(library,scene,category)
    }
    const {list,total,lines,size}=cache
    const hits=q?occurrences(library.filter(m=>!scene||sceneOf(m)===scene),q):[]
    const saved=new Set(schedule(library,events).map(c=>c.term))
    const top=list.slice(0,20).reduce((sum,r)=>sum+r.count,0)
    return `<div class="ia-tools">
      <form><input aria-label="查找原句" placeholder="输入英文单词或语块" value="${esc(q)}"><button>找原句</button></form>
      <select aria-label="选择场景"><option value="">全部场景</option>${scenes.map(s=>`<option ${s===scene?'selected':''}>${esc(s)}</option>`).join('')}</select>
      ${q?btn('清除搜索',change(()=>q='')):''}
      </div>
      ${q?`<h3>${esc(q)} · ${hits.length} 句 ${hits.length&&!saved.has(q)?btn('＋ 加入复习',write(hits[0],'save',q),'ia-primary'):''}</h3>
      <div class="ia-box">${hits.slice(0,limit).map(line).join('')||'当前场景暂无匹配原句'}</div>`:
      `${stats([['去重素材',size],['英文字幕',lines+' 句'],['总词次',total],category?['表达种类',list.length]:['前 20 词覆盖',total?(100*top/total).toFixed(1)+'%':'—']])}
      <div class="ia-tools">${['按词频学习','连续语块','话语标记','弱读与连读线索'].map((s,i)=>btn(s,change(()=>{category=i;limit=25}),category===i?'ia-primary':'')).join('')}</div>
      <p>${['按词形计数，优先学高频词可覆盖更多词次。点击单词查看不同语境。','同一句内相邻的两个或三个词，可能包含非固定搭配。','按内置表达表匹配，具体功能请结合原句判断。','字幕只提供候选，箭头后为可能听到的近似写法。请回到原声核对。'][category]}</p>
      <div class="ia-box">${list.slice(0,limit).map((r,i)=>`<div class="ia-row"><small>${String(i+1).padStart(2,'0')}</small>
        <div class="ia-grow">${btn(r.term,change(()=>{q=r.term; limit=25}),'ia-word')}${category===3?' → '+reductions.get(r.term):''}
        <div class="ia-track"><div style="width:${100*r.count/list[0].count}%"></div></div></div>
        <small>${r.count} 次 · ${r.sources.size} 份素材</small>
        ${saved.has(r.term)?'<small>已加入</small>':btn('＋ 复习',write(r.ref,'save',r.term))}</div>`).join('')||'暂无匹配的表达，试试其他场景。'}</div>` }
      ${(q?hits:list).length>limit?btn('再看 25 条',change(()=>limit+=25)):''}`
  }
  function review(cards,due){
    const pool=all?cards:due, card=pool[0]
    const head=`<div class="ia-tools">${btn('待复习 · '+due.length,change(()=>{all=false;turn=0;show=false}),!all?'ia-primary':'')}${btn('全部 · '+cards.length,change(()=>{all=true;turn=0;show=false}),all?'ia-primary':'')}</div>`
    if(!card) return head+`<div class="ia-box">${cards.length?'今天的复习已完成，下次复习在 '+new Date(cards[0].due).toLocaleString():'在精听页标记难点，或从语料库加入表达。重播满三次的句子也会出现在这里。'}</div>`
    const {term}=card
    const hits=term?occurrences(library,term):[]
    const examples=[card,...hits.filter(h=>h.m!==card.m),...hits.filter(h=>h.m===card.m && h.index!==card.index)]
    const r=examples[turn%examples.length]
    const say=()=>{
      if(!window.speechSynthesis) return ctx.toast('设备不支持合成语音，请打开原句精听')
      stop()
      const utterance=new SpeechSynthesisUtterance(r.m.cues[r.index].text)
      utterance.lang='en-US'
      utterance.onerror=e=>{if(!['interrupted','canceled'].includes(e.error))ctx.toast('合成语音不可用，请打开原句精听')}
      speaking=true
      window.speechSynthesis.speak(utterance)
    }
    return head+`<div class="ia-box ia-card"><small>听辨练习 · ${turn%examples.length+1} / ${examples.length} 个语境</small>
      <h2>${esc(term||'听整句，记下声音')}</h2>
      <div class="ia-tools">${btn('▶ 合成朗读',say,'ia-primary')}${examples.length>1?btn('换个语境',change(()=>{turn++;show=false})):''}${!show?btn('显示原句',change(()=>show=true)):''}</div>
      ${show?line(r)+(card.note&&r===card?'<p>上次记音 · '+esc(card.note)+'</p>':''):''}
      <div class="ia-tools">${btn('仍有困难',write(card,'hard',term))}${btn('已听懂 · '+[1,3,7,14,30,90,90][card.level]+' 天后',write(card,'known',term),'ia-primary')}</div>
      </div>${pool.slice(1,6).map(c=>`<div class="ia-row"><span class="ia-grow">${esc(c.term||c.m.cues[c.index].text)}</span>${open(c)}</div>`).join('')}`
  }
  const skipped=new Map(), cardKey=c=>c.term || JSON.stringify([c.m.id,c.index])
  let serial=0
  function render(){
    stop()
    actions.length=0
    const cards=schedule(library,events)
    if(mode==='review') cards.sort((a,b)=>(skipped.get(cardKey(a))||0)-(skipped.get(cardKey(b))||0))
    const due=cards.filter(c=>c.due<=Date.now())
    if(mode==='corpus'){
      host.innerHTML=browse()
      host.querySelector('select').onchange=e=>{scene=e.target.value;limit=25;render()}
      host.querySelector('form').onsubmit=e=>{e.preventDefault();q=normalize(host.querySelector('input').value);limit=25;render()}
    } else if(mode==='review'){
      host.innerHTML=review(cards,due)
    } else {
      const weak=cards.filter(c=>!c.level).sort((a,b)=>b.hard-a.hard || b.replay-a.replay)
      const count=t=>events.filter(e=>e.type===t).length
      const notes=events.filter(e=>e.type==='dictation'&&e.note).reverse()
      host.innerHTML=stats([['累计重播',count('replay')],['记音练习',count('dictation')],['已听懂条目',cards.length-weak.length],['到期复习',due.length]])+
        '<h3>值得再听的地方</h3><p>按困难标记次数、重播次数排列。重播也可能来自兴趣。</p><div class="ia-box">'+
        (weak.slice(0,10).map(c=>`<div class="ia-row"><div class="ia-grow">${esc(c.term||c.m.cues[c.index].text)}<br><small>${esc(sceneOf(c.m))} · 困难 ${c.hard} 次 · 重播 ${c.replay} 次</small></div>${open(c)}</div>`).join('')||'暂无未掌握条目')+
        '</div><h3>最近记音</h3><div class="ia-box">'+(notes.slice(0,8).map(e=>{
          const m=library.find(m=>m.id===e.mediaId)
          return m?.cues[e.index]?'<b>'+esc(e.note)+'</b>'+line({m,index:e.index}):''
        }).join('')||'在精听页用拼音、音标或自己的符号记录听到的声音。')+'</div>'
    }
  }
  render()
  return ()=>{stop();host.remove()}
}
