import { warmEntryMedia } from './ui/public/entryMedia'
const publicPath = window.location.pathname.replace(/\/+$/, '') || '/'
function showStartupError() {
  const panel = document.createElement('div')
  panel.style.cssText = 'padding:48px;font:16px system-ui'
  const message = document.createElement('p')
  message.textContent = '页面加载失败，请重试。'
  const retry = document.createElement('button')
  retry.textContent = '重新加载'; retry.onclick = () => window.location.reload()
  const login = document.createElement('a')
  login.textContent = '前往登录'; login.href = '/login'; login.style.marginLeft = '20px'
  panel.append(message, retry, login)
  document.getElementById('app')?.replaceChildren(panel)
}
warmEntryMedia(publicPath)
import('./main').then(module => module.bootstrap()).catch(showStartupError)
