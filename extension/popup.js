const state = document.querySelector('#state')
chrome.storage.local.get('token').then(data => {
  state.textContent = data.token ? '已保存配对凭据' : '尚未配对'
})
document.querySelector('form').onsubmit = async e => {
  e.preventDefault()
  const input = document.querySelector('input')
  try {
    const result = await chrome.runtime.sendMessage({code:input.value.trim()})
    if (result.error) throw Error(result.error)
    input.value = ''
    state.textContent = '配对成功'
  } catch(err) { state.textContent = err.message }
}
document.querySelector('#activate').onclick = async () => {
  try {
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true})
    if (!/^https?:/.test(tab.url)) throw Error()
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:['core.js','panel.js']})
    window.close()
  } catch { state.textContent = '请切换到普通网页并刷新后重试' }
}
