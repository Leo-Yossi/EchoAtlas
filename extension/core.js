globalThis.echoCore = (() => {
  function cue(start,end,raw){
    const lines = raw.replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').trim().split(/\r?\n/)
    const text = lines.filter(s=>!/\p{Script=Han}/u.test(s)).join(' ').trim()
    const zh = lines.filter(s=>/\p{Script=Han}/u.test(s)).join(' ').trim()
    return {start,end,text:text||zh,zh:text?zh:''}
  }
  function parse(input){
    const clock = x=>Math.round(x.replace(',','.').split(':').reduce((v,n)=>v*60+Number(n),0)*1000)/1000
    return input.replace(/\r\n?/g,'\n').split(/\n[ \t]*\n/).flatMap(block=>{
      const m = block.match(/^\s*((?:\d+:)?\d\d:\d\d[.,]\d+)\s*-->\s*((?:\d+:)?\d\d:\d\d[.,]\d+)[^\n]*\n([\s\S]+)/m)
      return m ? [cue(clock(m[1]),clock(m[2]),m[3])] : []
    }).filter(c=>c.text && c.end>c.start).sort((a,b)=>a.start-b.start)
  }
  function source(href){
    const u = new URL(href)
    const keep = ['v','p','id','bvid','aid']
    for(const key of [...u.searchParams.keys()]) if(!keep.includes(key))u.searchParams.delete(key)
    return u.origin+u.pathname+u.search
  }
  function index(cues,t){
    let l=0,r=cues.length
    while(l<r){
      const m=(l+r)>>1
      if(cues[m].start<=t) l=m+1
      else r=m
    }
    return l-1
  }
  function screenText(raw){
    const text=raw.replace(/\s+/g,' ').trim()
    return /(?:点击|点按)\s*(?:以)?查看设置$|click (?:here )?for settings$/i.test(text)?'':text
  }
  return {cue,parse,source,index,screenText}
})()
