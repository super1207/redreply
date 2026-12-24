import { createAdapterPanel } from './adapters.js'

const get = (id) => document.getElementById(id)
UI.shell('框架管理台', 'grid')
let section,
  paused = false,
  loaded = false
const snapshots = new Map()
function display() {
  section = location.hash.slice(1)
  const key = { logs: 'log', adapters: 'link', services: 'grid' }[section] || 'grid'
  UI.active(key)
  document.querySelector('.mast h1').textContent = { grid: '框架管理台', link: '连接', log: '日志' }[key]
  get('connections').hidden = key !== 'link'
  get('history').hidden = key !== 'log'
  get('plugin-tabs').hidden = key !== 'grid'
  get('plugins').hidden = key !== 'grid' || section === 'services'
  get('services').hidden = section !== 'services'
  for (const a of get('plugin-tabs').querySelectorAll('a')) {
    a.classList.toggle('active', a.hash === (section === 'services' ? '#services' : '#plugins'))
  }
  refresh()
}
async function perform(path, body) {
  try {
    await UI.request(path, body)
    UI.toast('操作已提交')
    refresh()
  } catch (err) {
    alert(err.message)
  }
}
function pluginAction(name, action) {
  if (action === 'disable' && !confirm(`禁用 ${name} 并停止运行？重启后仍保持禁用。`)) return
  if (action === 'stop' && !confirm(`本次停止 ${name}？不改变下次启动设置。`)) return
  perform('/api/plugins/' + encodeURIComponent(name) + '/' + action, {})
}
function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}
function pluginMenus(menus, pluginName) {
  return (menus || []).filter(function (menu) {
    return menu.plugin === pluginName
  })
}
const menuIcons = new Map([
  ['editor', 'code'],
  ['logs', 'log'],
  ['config', 'gear'],
])
function renderPlugins(plugins, menus) {
  const box = document.getElementById('plugins')
  box.innerHTML = ''
  if (!plugins.length) {
    box.className = 'empty'
    box.textContent = '暂无插件'
    return
  }
  box.className = ''
  plugins.forEach(function (plugin) {
    const card = el('div', 'card')
    card.appendChild(el('span', 'name', plugin.name))
    card.appendChild(
      el(
        'span',
        'badge ' + plugin.state,
        !plugin.enabled ? '已禁用' : plugin.running ? '运行中' : plugin.error ? '启动异常' : '已停止',
      ),
    )
    const summary =
      plugin.description || (plugin.provides.length ? '提供：' + plugin.provides.join('、') : '')
    card.appendChild(el('span', 'desc', summary))
    // 根据菜单 ID 匹配图标，第三方插件的其他入口使用通用链接图标。
    const links = pluginMenus(menus, plugin.name)
    if (links.length) {
      const linkRow = el('span', 'plugin-links')
      links.forEach(function (menu) {
        const link = document.createElement('a')
        link.href = menu.url
        link.dataset.icon = menuIcons.get(menu.id) || 'link'
        link.textContent = menu.label
        link.title = plugin.name + ' 插件页面'

        link.rel = 'noopener'
        linkRow.appendChild(link)
      })
      card.appendChild(linkRow)
    }
    const more = el('details')
    const heading = el('summary', '', '运行管理')
    heading.dataset.icon = 'activity'
    const actions = el('div', 'actions')
    function addAction(action, label, icon) {
      const button = el('button', '', label)
      button.dataset.icon = icon
      button.onclick = () => pluginAction(plugin.name, action)
      actions.appendChild(button)
    }
    if (plugin.enabled) addAction('disable', '禁用插件', 'ban')
    else addAction('enable', '启用插件', 'power')
    if (plugin.running) addAction('stop', '临时停止', 'stop')
    else if (plugin.enabled) addAction('start', '启动', 'play')
    more.append(heading, actions)
    card.appendChild(more)
    if (plugin.error) card.appendChild(el('span', 'desc', '错误：' + plugin.error))
    box.appendChild(card)
  })
}
function renderServices(services) {
  const box = document.getElementById('services')
  box.innerHTML = ''
  if (!services.length) {
    box.className = 'empty'
    box.textContent = '暂无服务'
    return
  }
  box.className = ''
  services.forEach(function (service) {
    const card = el('div', 'card')
    card.appendChild(el('span', 'name', service.name))
    card.appendChild(el('span', 'desc', service.owner ? '由插件 ' + service.owner + ' 提供' : '框架服务'))
    box.appendChild(card)
  })
}
const renderAdapters = createAdapterPanel({ get, el, perform, refresh })
const logView = new LogView(get('logs'), () => setPaused(true))
function setPaused(value) {
  paused = value
  get('pause').dataset.icon = paused ? 'play' : 'pause'
  get('pause').textContent = paused ? '恢复刷新' : '暂停刷新'
  get('pause').setAttribute('aria-pressed', String(paused))
  if (!paused) refresh()
}
function update(key, data, render) {
  const value = JSON.stringify(data)
  if (snapshots.get(key) === value) return
  render(data)
  snapshots.set(key, value)
}
let refreshing = false,
  refreshPending = false
async function refresh() {
  if (document.hidden || window.getSelection()?.toString()) return
  // 操作完成时可能还在读取操作前的概览。合并期间的刷新请求，结束后只补读一次。
  if (refreshing) {
    refreshPending = true
    return
  }
  refreshing = true
  try {
    const data = await UI.request('/api/overview')
    const scripts =
      data.menus.some((m) => m.url === '/redlang/') &&
      data.plugins.some((p) => p.name === 'redlang' && p.running)
    document.documentElement.toggleAttribute('data-no-scripts', !scripts)
    get('app-version').textContent = data.version
    update('plugins', [data.plugins, data.menus], (args) => renderPlugins(...args))
    update('adapters', data.adapters, renderAdapters)
    update('services', data.services, renderServices)
    loaded = true
    if (section === 'logs' && !paused) {
      const logs = await UI.request('/api/logs')
      if (!paused && !window.getSelection()?.toString()) {
        update('logs', logs, (rows) => {
          logView.records = rows.slice().reverse()
          logView.render()
        })
      }
    }
    get('feedback').textContent = ''
  } catch (err) {
    get('feedback').textContent = '刷新失败 · ' + err.message
    if (!loaded) get('plugins').textContent = ''
  } finally {
    refreshing = false
    if (refreshPending) {
      refreshPending = false
      refresh()
    }
  }
}
get('reload').onclick = refresh
get('pause').onclick = () => setPaused(!paused)
window.addEventListener('hashchange', () => {
  display()
  window.scrollTo(0, 0)
})
document.addEventListener('visibilitychange', refresh)
display()
setInterval(() => {
  if (!refreshing) refresh()
}, 5000)
