// 由框架提供，所有内置页面共用，不依赖插件的启动顺序。
window.UI = (() => {
  const root = document.documentElement
  const system = matchMedia('(prefers-color-scheme: dark)')
  const read = (name, fallback = '') => {
    try {
      return localStorage.getItem('redreply-' + name) ?? fallback
    } catch {
      return fallback
    }
  }
  function store(name, value) {
    try {
      localStorage.setItem('redreply-' + name, value)
      return true
    } catch {
      return false
    }
  }
  function appearance() {
    const tone = read('theme', 'system')
    root.dataset.theme = tone === 'system' ? (system.matches ? 'dark' : 'light') : tone
    root.dataset.shape = read('shape', 'square')
    root.dataset.motion = read('motion', 'auto')
    root.style.setProperty('--editor-size', (Number(read('font')) || 16) + 'px')
  }
  appearance()
  system.addEventListener('change', appearance)
  window.addEventListener('storage', appearance)
  window.addEventListener('pageshow', appearance)

  const icons = {
    code: 'M7 6l-6 6 6 6m10-12 6 6-6 6M14 3l-4 18',
    link: 'm9 15 6-6m-5-3 2-2a6 6 0 0 1 8 8l-2 2m-4 4-2 2a6 6 0 0 1-8-8l2-2',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    server: 'M3 3h18v7H3zM3 14h18v7H3zM7 6.5h1m-1 11h1',
    activity: 'M2 12h5l3-9 4 18 3-9h5',
    power: 'M12 2v10M6 5a9 9 0 1 0 12 0',
    ban: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M6 6l12 12',
    stop: 'M5 5h14v14H5z',
    filter: 'M3 4h18l-7 9v6l-4 2v-8z',
    terminal: 'M3 5l7 7-7 7m10 0h8',
    logout: 'M10 3H4v18h6M9 12h12m-5-5 5 5-5 5',
    log: 'M4 2h12l4 4v16H4zM8 8h4m-4 5h8m-8 4h6',
    gear: 'M3 6h4m4 0h10M3 18h10m4 0h4M9 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm6 12a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
    back: 'M15 4l-8 8 8 8',
    next: 'M9 4l8 8-8 8',
    plus: 'M5 12h14M12 5v14',
    folder: 'M3 6q0-2 2-2h5l2 3h8q1 0 1 2v10H3z',
    play: 'M6 3v18l14-9z',
    close: 'M6 6l12 12M6 18 18 6',
    more: 'M5 12h.2M12 12h.2M19 12h.2',
    undo: 'M9 5 3 11l6 6M3 11h11q7 0 7 8',
    redo: 'm15 5 6 6-6 6m6-6H10q-7 0-7 8',
    search: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0m-2 6 6 6',
    save: 'M4 3h12l5 5v13H3V3zM8 3v6h7V3M7 21v-8h10v8',
    edit: 'm15 5 4 4M4 16 17 3a1.5 1.5 0 0 1 2 0l2 2a1.5 1.5 0 0 1 0 2L8 20l-5 1z',
    trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
    remove: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M8 12h8',
    upload: 'M12 16V3m-6 6 6-6 6 6M3 15v5h18v-5',
    download: 'M12 3v13m-6-6 6 6 6-6M3 15v5h18v-5',
    copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
    refresh: 'M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 16-1l1 2M3 14l1 2a8.5 8.5 0 0 0 16-1',
    pause: 'M6 4h3v16H6zM15 4h3v16h-3z',
    sort: 'M8 20V4L3 9m5-5 5 5m3-5v16l5-5m-5 5-5-5',
    check: 'm4 12 5 5L20 6',
    book: 'M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4Q16 3 12 6v15',
    send: 'M3 10 21 3l-7 18-3-8zM11 13 21 3',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
  }
  const icon = (name) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[name]}"/></svg>`
  // 带文字的操作共用同一组路径。图标由 CSS 绘制，更新按钮文字时不必重建 SVG。
  const iconStyles = document.createElement('style')
  iconStyles.textContent = Object.entries(icons)
    .map(([name, path]) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`
      return `[data-icon="${name}"]::before{--action-icon:url("data:image/svg+xml,${encodeURIComponent(svg)}")}`
    })
    .join('')
  document.head.append(iconStyles)
  function toast(message) {
    let node = document.getElementById('ui-toast')
    if (!node) {
      node = document.createElement('div')
      node.id = 'ui-toast'
      node.setAttribute('role', 'status')
      document.body.append(node)
    }
    node.textContent = message
    node.hidden = false
    clearTimeout(node.timer)
    node.timer = setTimeout(() => (node.hidden = true), 3200)
  }
  // 响应丢失时只回读一次。提交脚本可能触发初始化，不能自动重发。
  async function saveChecked(path, body, verify) {
    const toast = document.getElementById('ui-toast')
    if (toast) toast.hidden = true
    try {
      await api(path, body)
    } catch (error) {
      if (!(error instanceof TypeError)) throw error
      try {
        if (await verify()) return
      } catch {
        throw Error('网络中断，保存结果待确认。请恢复连接后核对内容。')
      }
      throw Error('服务器内容与本地不一致，修改已保留。请检查网络后重试。')
    }
  }
  async function writeTool(title, init) {
    const main = document.querySelector('main')
    main.hidden = true
    try {
      const write = await access()
      shell(title, 'code', { write, back: '/redlang/', nav: false })
      if (write) await init()
      else main.textContent = '当前为只读模式，此工具需要管理权限。'
    } catch (error) {
      main.textContent = error.message
    } finally {
      main.removeAttribute('v-cloak')
      main.hidden = false
    }
  }
  async function request(url, body) {
    const res = await fetch(
      url,
      body === undefined
        ? { cache: 'no-store' }
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          },
    )
    if (res.redirected || res.status === 401) throw Error('请重新登录')
    const raw = await res.text()
    let result
    try {
      result = JSON.parse(raw)
    } catch {
      throw Error(raw.slice(0, 160) || '请求失败')
    }
    if (!res.ok || result.retcode !== 0) {
      throw Error(
        result.data?.message ||
          result.message ||
          (typeof result.data === 'string' && result.data) ||
          '请求失败，请检查权限和运行日志',
      )
    }
    return result.data
  }
  const api = (path, body) => request('/redlang/api/' + path, body)
  const access = () => request('/ui/access').then((data) => data.write)
  const menu = [
    ['code', '脚本', '/redlang/'],
    ['link', '连接', '/#adapters'],
    ['grid', '插件', '/#plugins'],
    ['log', '日志', '/#logs'],
  ]
  function active(key) {
    for (const item of document.querySelectorAll('.dock a')) {
      if (item.dataset.key === key) item.setAttribute('aria-current', 'page')
      else item.removeAttribute('aria-current')
    }
  }
  function settings(write) {
    const dialog = document.createElement('dialog')
    dialog.className = 'preferences'
    dialog.innerHTML = `<div class="line"><h2>工具与偏好</h2><button data-close class="dismiss" aria-label="关闭"></button></div>
          <label>界面风格<select data-option="shape"><option value="square">直角 · 网格</option><option value="round">圆角 · 玻璃</option></select></label>
          <label>明暗模式<select data-option="theme"><option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option></select></label>
          <label>编辑字号<select data-option="font">${[14, 16, 18, 20, 24].map((n) => `<option value="${n}">${n} px</option>`).join('')}</select></label>
          <label>动效<select data-option="motion"><option value="auto">跟随系统</option><option value="reduce">减少动效</option></select></label>
          <div class="actions">
            ${
              write && !root.hasAttribute('data-no-scripts')
                ? `<a data-icon="play" href="/redlang/debug.html">独立调试</a>
            <a data-icon="filter" href="/redlang/gobal_filter.html">全局过滤器</a>
            <a data-icon="terminal" href="/redlang/gobal_init.html">全局初始化器</a>
            <a data-icon="clock" href="/redlang/crontool.html">CRON 校验</a>`
                : ''
            }
            <a data-icon="book" href="/docs/" target="_blank" rel="noopener">使用文档 ↗</a>
            <a data-icon="code" href="https://github.com/super1207/redreply" target="_blank" rel="noopener">源代码 ↗</a>
          </div><form action="/logout" method="post"><button data-icon="logout">退出登录</button></form>`
    for (const select of dialog.querySelectorAll('select')) {
      const key = select.dataset.option
      select.value = read(key, key === 'font' ? '16' : select.options[0].value)
      select.onchange = () => {
        if (!store(key, select.value)) return alert('浏览器未允许保存偏好')
        appearance()
      }
    }
    dialog.querySelector('button').onclick = () => dialog.close()
    dialog.querySelector('form').onsubmit = () => {
      try {
        for (const k of Object.keys(sessionStorage)) {
          if (k.startsWith('redreply-draft:') || k === 'redreply-script-list') sessionStorage.removeItem(k)
        }
        for (const k of Object.keys(localStorage)) {
          if (k.startsWith('debug_') || k === 'redreply-recent') localStorage.removeItem(k)
        }
      } catch {}
    }
    dialog.onclose = () => dialog.remove()
    document.body.append(dialog)
    dialog.showModal()
    return dialog
  }
  // 仅比较本页表单控件，不持久化账号、密码或密钥。
  function guardConfig(form) {
    const fields = [...form.querySelectorAll('input,textarea,select')]
    const status = form.querySelector('#status')
    const bar = form.querySelector('.save-bar')
    const unsaved = '配置已修改，尚未保存'
    const value = (field) => (field.type === 'checkbox' ? field.checked : field.value)
    let saved
    function warn(event) {
      event.preventDefault()
      event.returnValue = ''
    }
    // 键盘弹出或状态栏增高时，让当前输入框留在保存栏上方。
    function revealField() {
      const field = document.activeElement
      if (!fields.includes(field)) return
      const rect = field.getBoundingClientRect()
      const overlap = rect.bottom + 10 - bar.getBoundingClientRect().top
      if (overlap > 0 && rect.top > 10) window.scrollBy(0, Math.min(overlap, rect.top - 10))
    }
    form.addEventListener('focusin', () => requestAnimationFrame(revealField))
    window.addEventListener('resize', revealField)
    new ResizeObserver(revealField).observe(bar)
    function update(event) {
      const dirty = saved && fields.some((field, i) => field.validity.badInput || value(field) !== saved[i])
      if (dirty) window.addEventListener('beforeunload', warn)
      else window.removeEventListener('beforeunload', warn)
      if (dirty && event && status.textContent !== unsaved) {
        status.className = ''
        status.textContent = unsaved
      } else if (!dirty && status.textContent === unsaved) {
        status.textContent = ''
      }
    }
    form.addEventListener('input', update)
    form.addEventListener('change', update)
    return function markSaved() {
      saved = fields.map(value)
      update()
    }
  }
  function shell(title, key, { back, write = true, nav = true } = {}) {
    const head = document.createElement('header')
    head.className = 'mast'
    head.innerHTML = `${back ? `<a class="icon" href="${back}" aria-label="返回">${icon('back')}</a>` : `<a class="logo" href="${write ? '/' : '/redlang/'}" aria-label="红色问答首页"><img src="/favicon.ico" width="44" height="44" alt="" /></a>`}
            <h1></h1><span id="app-version"></span>${write ? '' : '<span class="badge">只读</span>'}
            <button class="icon" aria-label="工具与偏好">${icon('gear')}</button>`
    head.querySelector('h1').textContent = title
    head.querySelector('button').onclick = () => settings(write)
    document.body.prepend(head)
    if (nav && write) {
      document.body.classList.add('with-nav')
      const dock = document.createElement('nav')
      dock.className = 'dock'
      dock.setAttribute('aria-label', '主导航')
      dock.innerHTML = menu
        .map(([name, label, url]) => `<a data-key="${name}" href="${url}">${icon(name)}${label}</a>`)
        .join('')
      document.body.append(dock)
      active(key)
    }
  }
  return {
    read,
    store,
    icon,
    toast,
    guardConfig,
    saveChecked,
    writeTool,
    request,
    api,
    access,
    active,
    settings,
    shell,
  }
})()
