// All positions in this view use cue indices. Times on the media clock use seconds.
export function studio(root, media, ctx) {
  const { cues } = media
  if (!cues?.length) {
    root.textContent = '没有可练习的字幕，请导入带时间轴的字幕。'
    return () => {}
  }
  root.innerHTML = `<div class="studio">
    <div>
      <video playsinline preload="metadata" controls hidden></video>
      <section class="deck">
        <div class="line"><small class="kind"></small><small class="pos"></small><a hidden target="_blank" rel="noopener noreferrer">打开原片 ↗</a></div>
        <div class="phrase" lang="en"></div><div class="meaning"></div>
        <div class="line">
          <button class="prev" aria-label="上一句">‹</button>
          <button class="go">▶ 播放</button>
          <button class="next" aria-label="下一句">›</button>
          <button class="again">↻ 重听</button>
          <select class="mode" aria-label="播放模式"><option>连续播放</option><option>单句暂停</option><option>循环本句</option></select>
          <select class="rate" aria-label="语速"><option>0.6×</option><option>0.8×</option><option selected>1×</option><option>1.25×</option><option>1.5×</option></select>
        </div>
      </section>
      <section class="practice">
        <div class="line">
          <button class="blind" aria-pressed="false">盲听记音</button>
          <button class="zh" aria-pressed="false">显示译文</button>
          <button class="save">☆ 收藏本句</button>
          <button class="hard">没听清</button>
          <button class="known">听懂了</button>
        </div>
        <textarea rows="2" aria-label="听写" placeholder="按听到的声音记下来，拼音、音标或英文都可以…"></textarea>
        <div class="line"><button class="submit">保存并对照</button>
          <button class="rec">● 录音跟读</button>
          <small class="hint">录音仅供本句临时回听</small>
        </div>
        <audio hidden controls></audio>
      </section>
    </div>
    <section class="transcript">
      <div class="line"><b>逐句精听</b><button class="follow">定位当前句</button></div>
      <div class="rows"></div>
    </section>
  </div>`
  const view = root.firstElementChild
  const $ = s => view.querySelector(s)
  const video = $('video'), audio = $('audio'), list = $('.rows'), note = $('textarea')
  let i = Math.min(cues.length - 1, Math.max(0, Number(ctx.index) || 0))
  let blind = false, revealed = false, zh = false, playing = false, file = !!media.src
  let disposed = false, timer, sequence = 0, rec, recId = 0, recTimer, blobURL
  const drafts = new Map()
  const synth = window.speechSynthesis
  const clock = t => [Math.floor(t/60), Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':')
  async function log(type, message, body='') {
    try {
      await ctx.event(type, i, '', body)
      if (!disposed && message) ctx.toast(message)
    } catch {
      if (!disposed) ctx.toast('记录未保存，请检查本地服务')
    }
  }
  const rows = cues.map((cue, j) => {
    const row = document.createElement('button')
    row.innerHTML = '<small></small><span lang="en"></span>'
    row.firstChild.textContent = clock(cue.start)
    row.lastChild.textContent = cue.text
    row.onclick = () => jump(j)
    list.append(row)
    return row
  })
  function locate() {
    list.scrollTop = rows[i].offsetTop - list.clientHeight/3
  }
  function draw() {
    const cue = cues[i]
    $('.pos').textContent = (i+1)+' / '+cues.length+'  ·  '+clock(cue.start)+' – '+clock(cue.end)
    $('.kind').textContent = media.id.startsWith('demo') ? '示范课 · 合成音' : file ? '原声播放' : '浏览器合成朗读'
    $('.prev').disabled = !i
    $('.next').disabled = i === cues.length-1
    list.querySelector('[aria-current]')?.removeAttribute('aria-current')
    rows[i].setAttribute('aria-current', 'true')
    const hidden = blind && !revealed
    list.classList.toggle('masked',blind)
    const phrase = $('.phrase')
    phrase.replaceChildren()
    if (hidden) phrase.textContent = '·  ·  ·'
    else for (const s of cue.text.split(/([A-Za-z]+(?:['’-][A-Za-z]+)*)/g)) {
      if (!/^[a-z]/i.test(s)) { phrase.append(s); continue }
      const word = document.createElement('button')
      word.textContent = s
      word.title = '查看其他语境'
      word.onclick = () => { stop(); ctx.lookup(s.toLowerCase()) }
      phrase.append(word)
    }
    $('.meaning').textContent = hidden ? '只听声音，记下听感后再对照' :
      zh ? cue.zh || '此句暂无译文' : '点击英文单词查看语境'
    note.value = drafts.get(i) || ''
    $('.blind').textContent = blind ? '退出盲听' : '盲听记音'
    $('.blind').setAttribute('aria-pressed',blind)
    $('.zh').setAttribute('aria-pressed',zh)
    $('.zh').textContent = zh ? '隐藏译文' : '显示译文'
    $('.zh').disabled = hidden
    if (media.url) try {
      const u = new URL(media.url)
      if (/^https?:$/.test(u.protocol)) {
        if (/(^|\.)(youtube\.com|youtu\.be|bilibili\.com)$/i.test(u.hostname)) u.searchParams.set('t', Math.floor(cue.start))
        $('a').href = u.href
        $('a').hidden = false
      }
    } catch { /* Local subtitle imports can have no origin. */ }
  }
  function select(j) {
    if (j !== i) {
      clearRecording()
      i = j
      revealed = false
      draw()
      locate()
      log('progress')
    }
  }
  function status(active) {
    playing = active
    $('.go').textContent = active ? 'Ⅱ 暂停' : '▶ 播放'
  }
  function stop() {
    sequence++
    clearTimeout(timer)
    if (file) video.pause()
    else if (playing) synth?.cancel()
    status(false)
  }
  function play(fromStart = false) {
    if (disposed) return
    audio.pause()
    if (rec?.state === 'recording') rec.stop()
    const id = ++sequence
    const rate = parseFloat($('.rate').value)
    if (file) {
      video.playbackRate = rate
      if (fromStart || video.ended || video.currentTime < cues[i].start ||
          video.currentTime >= cues[i].end) video.currentTime = cues[i].start
      video.play().catch(() => {
        if (id === sequence && file && !disposed) ctx.toast('请检查媒体格式或点击视频播放')
      })
      return
    }
    if (!synth) return ctx.toast('当前浏览器不支持语音合成')
    const speech = new SpeechSynthesisUtterance(cues[i].text)
    speech.lang = 'en-US'
    speech.rate = rate
    speech.voice = synth.getVoices().find(v => v.localService && /^en/i.test(v.lang)) || null
    speech.onend = () => {
      if (disposed || id !== sequence) return
      const mode = $('.mode').selectedIndex
      if (mode === 1 || (!mode && i === cues.length-1)) return status(false)
      timer = setTimeout(() => {
        if (id !== sequence || disposed) return
        if (!mode) select(i+1)
        play()
      }, 450)
    }
    speech.onerror = () => {
      if (disposed || id !== sequence) return
      status(false)
      ctx.toast('朗读失败，请检查系统英文语音包')
    }
    status(true)
    synth.speak(speech)
  }
  function jump(j) {
    stop()
    select(j)
    play(true)
  }
  // Binary search keeps scrubbing responsive even with long transcripts.
  function sync() {
    if (!file || disposed || video.seeking) return
    const t = video.currentTime
    if (!video.paused && $('.mode').selectedIndex && t >= cues[i].end) {
      video.pause()
      video.currentTime = cues[i].start
      if ($('.mode').selectedIndex === 2) play(true)
      return
    }
    let lo = 0, hi = cues.length
    while (hi-lo > 1) {
      const mid = (hi+lo)>>1
      if (cues[mid].start <= t) lo = mid
      else hi = mid
    }
    if (!$('.mode').selectedIndex || t < cues[i].start || video.paused) select(lo)
  }
  const interval = setInterval(() => { if (!video.paused) sync() }, 60)
  if (file) {
    video.hidden = false
    video.onloadedmetadata = () => { video.currentTime = cues[i].start }
    video.onplay = () => { audio.pause(); status(true) }
    video.onpause = () => status(false)
    video.onseeked = sync
    video.onended = () => { if ($('.mode').selectedIndex === 2) play(true) }
    video.onerror = () => {
      if (disposed) return
      stop()
      file = false
      video.hidden = true
      draw()
      ctx.toast('媒体无法播放，已切换到合成朗读')
    }
    video.src = media.src
  }
  function clearRecording() {
    recId++
    clearTimeout(recTimer)
    if (rec && rec.state !== 'inactive') rec.stop()
    rec?.stream.getTracks().forEach(t => t.stop())
    rec = null
    audio.pause()
    audio.hidden = true
    if (blobURL) URL.revokeObjectURL(blobURL)
    blobURL = ''
    $('.rec').textContent = '● 录音跟读'
    $('.rec').disabled = false
  }
  $('.rec').onclick = async () => {
    if (rec) {
      if (rec.state !== 'inactive') rec.stop()
      return
    }
    stop()
    clearRecording()
    const id = recId
    $('.rec').disabled = true
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio:true })
      if (id !== recId) return stream.getTracks().forEach(t=>t.stop())
      stop()
      rec = new MediaRecorder(stream)
      const chunks = []
      rec.ondataavailable = e => chunks.push(e.data)
      rec.onstop = () => {
        stream.getTracks().forEach(t=>t.stop())
        if (id !== recId) return
        clearTimeout(recTimer)
        blobURL = URL.createObjectURL(new Blob(chunks, { type:rec.mimeType }))
        audio.src = blobURL
        audio.hidden = false
        rec = null
        $('.rec').textContent = '● 重新录音'
      }
      rec.start()
      $('.rec').textContent = '■ 停止录音'
      $('.rec').disabled = false
      recTimer = setTimeout(() => { if (rec?.state === 'recording') rec.stop() }, 60000)
    } catch {
      stream?.getTracks().forEach(t=>t.stop())
      if (id === recId) {
        clearRecording()
        ctx.toast('无法录音，请检查麦克风权限')
      }
    }
  }
  audio.onplay = stop
  $('.follow').onclick = locate
  $('.prev').onclick = () => jump(i-1)
  $('.next').onclick = () => jump(i+1)
  $('.go').onclick = () => playing ? stop() : play()
  $('.again').onclick = () => { log('replay'); jump(i) }
  $('.rate').onchange = () => {
    if (file) video.playbackRate = parseFloat($('.rate').value)
    else if (playing) jump(i)
  }
  $('.blind').onclick = () => {
    blind = !blind
    revealed = false
    $('.mode').selectedIndex = blind ? 1 : 0
    draw()
    if (blind) { note.focus(); jump(i) }
  }
  $('.zh').onclick = () => { zh = !zh; draw() }
  note.oninput = () => drafts.set(i, note.value)
  $('.submit').onclick = () => {
    stop()
    revealed = true
    if (note.value.trim()) log('dictation','记音已保存',note.value.trim())
    else ctx.toast('已显示原句，未填写记音')
    draw()
  }
  $('.save').onclick = () => log('save','已收藏本句')
  $('.hard').onclick = () => log('hard','已标记没听清')
  $('.known').onclick = () => log('known','已标记听懂')
  draw()
  locate()
  return () => {
    disposed = true
    clearInterval(interval)
    clearRecording()
    stop()
    video.removeAttribute('src')
    video.load()
  }
}
