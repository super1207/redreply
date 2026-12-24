const ADAPTER_FIELDS = {
  onebot11: ['uri'],
  ovo: ['uri'],
  satori: ['tls', 'uri', 'token'],
  qqguild_public: ['appid', 'appsecret', 'guild-token'],
  qqguild_private: ['appid', 'appsecret', 'guild-token'],
  kook: ['kook-token'],
  telegram: ['tg-token', 'tg-proxy', 'tg-updates'],
  email: [
    'email-user',
    'email-pass',
    'imap-server',
    'imap-port',
    'imap-ssl',
    'smtp-server',
    'smtp-port',
    'smtp-ssl',
  ],
  yunhu: ['yunhu-url', 'yunhu-token', 'yunhu-self'],
}
const ADAPTER_HELP = {
  onebot11:
    'onebot11 示例 uri：\nws://127.0.0.1:5700\nws://127.0.0.1:5700?access_token=77156\nwss://127.0.0.1:5700',
  ovo: 'olivos（ovo）示例 uri（通常不需要手动设置）：\n127.0.0.1:1123',
  satori:
    'tls：是否使用 https/wss，通常选否\nuri：127.0.0.1:8080/v1\ntoken：除非启用了 satori 的 token 验证，否则留空',
  qqguild_public: '官方QQ；频道私信和Q单聊仅支持被动回复。',
  qqguild_private: '官方QQ 私有部署：填写 AppID / AppSecret / Token。',
  kook: '填写 kook 机器人 Token。',
  email: '99% 情况下 IMAP 端口 993，SMTP 端口 587，SSL 都选是。',
  telegram: 'Proxy 支持 http 代理，如 http://127.0.0.1:7890；不需要代理则留空。',
  yunhu: '自用协议，若有需要请联系红色问答作者。',
}

// 每个连接面板独立管理表单。概览刷新只更新列表，不覆盖正在编辑的字段。
export function createAdapterPanel({ get, el, perform, refresh }) {
  let editingUrl = ''
  function adapterField(id) {
    return get('adp-' + id)
  }
  function adapterValue(id) {
    return adapterField(id).value.trim()
  }
  function clearAdapterError() {
    get('adp-error').textContent = ''
    const field = get('adapter-dialog').querySelector('[aria-invalid]')
    field?.removeAttribute('aria-invalid')
    field?.removeAttribute('aria-describedby')
  }
  function syncAdapterFields() {
    const type = get('adp-type').value
    clearAdapterError()
    get('adp-guide').textContent = ADAPTER_HELP[type]
    const visible = ADAPTER_FIELDS[type] || []
    get('telegram-options').hidden = type !== 'telegram'
    get('email-options').hidden = type !== 'email'
    document.querySelectorAll('#adapter-dialog .dlg-row[data-field]').forEach(function (row) {
      row.style.display = visible.indexOf(row.getAttribute('data-field')) >= 0 ? '' : 'none'
    })
  }
  function resetAdapterFields() {
    ;[
      'uri',
      'token',
      'appid',
      'appsecret',
      'guild-token',
      'kook-token',
      'tg-token',
      'tg-proxy',
      'tg-updates',
      'email-user',
      'email-pass',
      'imap-server',
      'smtp-server',
      'yunhu-url',
      'yunhu-token',
      'yunhu-self',
    ].forEach(function (id) {
      adapterField(id).value = ''
    })
    adapterField('tls').value = '0'
    adapterField('imap-port').value = '993'
    adapterField('imap-ssl').value = '1'
    adapterField('smtp-port').value = '587'
    adapterField('smtp-ssl').value = '1'
  }
  function parseAdapterUrl(raw) {
    const set = function (id, value) {
      if (value !== undefined && value !== null) adapterField(id).value = String(value)
    }
    try {
      if (raw.startsWith('satori://')) {
        const obj = JSON.parse(raw.slice(9))
        get('adp-type').value = 'satori'
        set('uri', obj.uri)
        set('token', obj.token)
        adapterField('tls').value = obj.use_tls ? '1' : '0'
      } else if (raw.startsWith('ovo://')) {
        get('adp-type').value = 'ovo'
        set('uri', raw.slice(6))
      } else if (raw.startsWith('qqguild_private://')) {
        const obj = JSON.parse(raw.slice(18))
        get('adp-type').value = 'qqguild_private'
        set('appid', obj.AppID)
        set('appsecret', obj.AppSecret)
        set('guild-token', obj.Token)
      } else if (raw.startsWith('qqguild_public://')) {
        const obj = JSON.parse(raw.slice(17))
        get('adp-type').value = 'qqguild_public'
        set('appid', obj.AppID)
        set('appsecret', obj.AppSecret)
        set('guild-token', obj.Token)
      } else if (raw.startsWith('kook://')) {
        const obj = JSON.parse(raw.slice(7))
        get('adp-type').value = 'kook'
        set('kook-token', obj.Token)
      } else if (raw.startsWith('telegram://')) {
        const obj = JSON.parse(raw.slice(11))
        get('adp-type').value = 'telegram'
        set('tg-token', obj.Token)
        set('tg-proxy', obj.Proxy)
        if (Array.isArray(obj.AllowedUpdates)) set('tg-updates', obj.AllowedUpdates.join(','))
      } else if (raw.startsWith('email://')) {
        const obj = JSON.parse(raw.slice(8))
        get('adp-type').value = 'email'
        set('email-user', obj.username)
        set('email-pass', obj.password)
        set('imap-server', obj.imap_server)
        set('imap-port', obj.imap_port)
        adapterField('imap-ssl').value = obj.imap_ssl ? '1' : '0'
        set('smtp-server', obj.smtp_server)
        set('smtp-port', obj.smtp_port)
        adapterField('smtp-ssl').value = obj.smtp_ssl ? '1' : '0'
      } else if (raw.startsWith('yunhu://')) {
        const obj = JSON.parse(raw.slice(8))
        get('adp-type').value = 'yunhu'
        set('yunhu-url', obj.url)
        set('yunhu-token', obj.token)
        set('yunhu-self', obj.self_id)
      } else {
        get('adp-type').value = 'onebot11'
        set('uri', raw)
      }
    } catch (error) {
      get('adp-type').value = 'onebot11'
      set('uri', raw)
    }
  }
  function openAdapterDialog(url) {
    if (get('adp-ok').disabled) return UI.toast('上一条连接配置还在提交，请稍候')
    editingUrl = url || ''
    resetAdapterFields()
    get('adp-guide').hidden = true
    get('adp-help').setAttribute('aria-expanded', 'false')
    get('adp-title').textContent = url ? '修改连接' : '添加连接'
    get('adp-ok').dataset.icon = url ? 'save' : 'plus'
    get('adp-ok').textContent = url ? '保存修改' : '添加连接'
    if (editingUrl) {
      parseAdapterUrl(editingUrl)
    } else {
      get('adp-type').value = 'onebot11'
    }
    get('telegram-options').open = !!(adapterValue('tg-proxy') || adapterValue('tg-updates'))
    get('email-options').open =
      adapterValue('imap-port') !== '993' ||
      adapterValue('smtp-port') !== '587' ||
      adapterValue('imap-ssl') !== '1' ||
      adapterValue('smtp-ssl') !== '1'
    syncAdapterFields()
    get('adapter-dialog').showModal()
    get('adapter-dialog').scrollTop = 0
  }
  function buildAdapterUrl() {
    const type = get('adp-type').value
    const value = adapterValue
    if (type === 'onebot11') return value('uri')
    if (type === 'ovo') return 'ovo://' + value('uri')
    if (type === 'satori') {
      return (
        'satori://' +
        JSON.stringify({ uri: value('uri'), token: value('token'), use_tls: value('tls') === '1' })
      )
    }
    if (type === 'qqguild_public' || type === 'qqguild_private') {
      return (
        type +
        '://' +
        JSON.stringify({ AppID: value('appid'), AppSecret: value('appsecret'), Token: value('guild-token') })
      )
    }
    if (type === 'kook') return 'kook://' + JSON.stringify({ Token: value('kook-token') })
    if (type === 'telegram') {
      const config = { Token: value('tg-token'), Proxy: value('tg-proxy') }
      const updates = value('tg-updates')
        .split(',')
        .map(function (name) {
          return name.trim()
        })
        .filter(Boolean)
      if (updates.length) config.AllowedUpdates = Array.from(new Set(updates))
      return 'telegram://' + JSON.stringify(config)
    }
    if (type === 'email') {
      return (
        'email://' +
        JSON.stringify({
          username: value('email-user'),
          password: adapterField('email-pass').value,
          imap_server: value('imap-server'),
          imap_port: parseInt(value('imap-port'), 10) || 0,
          imap_ssl: value('imap-ssl') === '1',
          smtp_server: value('smtp-server'),
          smtp_port: parseInt(value('smtp-port'), 10) || 0,
          smtp_ssl: value('smtp-ssl') === '1',
        })
      )
    }
    if (type === 'yunhu') {
      return (
        'yunhu://' +
        JSON.stringify({ url: value('yunhu-url'), token: value('yunhu-token'), self_id: value('yunhu-self') })
      )
    }
    return ''
  }
  function adapterAction(path, body) {
    if (
      path.endsWith('/remove') &&
      !confirm(`删除这条 ${adapterProtocolLabel(body.url)} 连接？需要重新填写配置才能恢复。`)
    )
      return
    if (body.enabled === false && !confirm('停用后将停止收发消息，配置会保留。')) return
    perform(path, body)
  }
  async function submitAdapterDialog() {
    clearAdapterError()
    const type = adapterValue('type')
    const edit = editingUrl
    const error = get('adp-error')
    for (const key of ADAPTER_FIELDS[type]) {
      if (['tg-updates', 'tg-proxy'].includes(key) || (type === 'satori' && key === 'token')) continue
      if (
        !adapterValue(key) ||
        (key.endsWith('-port') && !/^\d+$/.test(adapterValue(key))) ||
        (key.endsWith('-port') && !(+adapterValue(key) > 0 && +adapterValue(key) <= 65535))
      ) {
        error.textContent = key.endsWith('-port')
          ? '端口应为 1 至 65535 之间的整数'
          : '请填写 ' + adapterField(key).parentElement.firstElementChild.textContent
        const field = adapterField(key)
        field.setAttribute('aria-invalid', 'true')
        field.setAttribute('aria-describedby', 'adp-error')
        const group = field.closest('details')
        if (group) group.open = true
        field.focus({ preventScroll: true })
        field.scrollIntoView({ block: 'nearest' })
        return
      }
    }
    const url = buildAdapterUrl()
    const box = get('adapter-dialog')
    const submit = get('adp-ok')
    const label = submit.textContent
    submit.textContent = '正在提交…'
    const controls = box.querySelectorAll('.dlg-body :is(input,select,button)')
    controls.forEach((control) => (control.disabled = true))
    box.setAttribute('aria-busy', 'true')
    try {
      await UI.request(
        '/api/adapters/' + (edit ? 'update' : 'add'),
        edit ? { url: edit, new_url: url } : { url },
      )
      get('adapter-dialog').close()
      UI.toast('配置已提交，请查看连接状态')
      refresh()
    } catch (err) {
      if (box.open) error.textContent = err.message
      else UI.toast('提交连接失败 · ' + err.message)
    } finally {
      controls.forEach((control) => (control.disabled = false))
      box.removeAttribute('aria-busy')
      submit.textContent = label
    }
  }
  get('add').onclick = () => openAdapterDialog('')
  get('adp-type').addEventListener('change', syncAdapterFields)
  get('adp-help').addEventListener('click', function () {
    const guide = get('adp-guide')
    guide.hidden = !guide.hidden
    this.setAttribute('aria-expanded', String(!guide.hidden))
  })
  get('adapter-dialog').addEventListener('input', clearAdapterError)
  get('adp-ok').addEventListener('click', submitAdapterDialog)
  get('adp-cancel').addEventListener('click', function () {
    get('adapter-dialog').close()
  })
  function renderAdapters(adapters) {
    const box = document.getElementById('adapters')
    box.innerHTML = ''
    const entries = adapters.entries || []
    const bots = adapters.bots || []

    const online = entries.filter((e) => e.enabled && bots.some((bot) => bot.url === e.url && bot.alive))
    get('online').textContent = online.length + ' 个在线 / 共 ' + entries.length + ' 个'
    if (!entries.length) {
      const empty = el('div', 'card')
      empty.appendChild(el('span', 'desc', '暂无连接配置'))
      box.appendChild(empty)
      return
    }
    const list = el('div', 'adapter-list')
    entries.forEach(function (entry, index) {
      const bot = bots.filter(function (item) {
        return item.url === entry.url
      })[0]
      const item = el('div', 'adapter-item')

      const info = el('div', 'info')
      const title = el('div', 'title')
      title.appendChild(el('span', '', adapterProtocolLabel(entry.url)))
      if (!entry.enabled) {
        title.appendChild(el('span', 'badge', '已停用'))
      } else if (bot && bot.alive) {
        title.appendChild(el('span', 'badge started', '已连接'))
      } else {
        title.appendChild(el('span', 'badge', '未连接'))
      }
      info.appendChild(title)
      info.appendChild(el('div', 'url', maskAdapterUrl(entry.url, index)))
      item.appendChild(info)

      const actions = el('div', 'actions')
      if (entry.enabled) {
        const reconnect = el('button', '', '重连')
        reconnect.dataset.icon = 'refresh'
        reconnect.onclick = function () {
          adapterAction('/api/adapters/reconnect', { url: entry.url })
        }
        actions.appendChild(reconnect)
        const disable = el('button', '', '停用')
        disable.dataset.icon = 'pause'
        disable.onclick = function () {
          adapterAction('/api/adapters/toggle', { url: entry.url, enabled: false })
        }
        actions.appendChild(disable)
      } else {
        const enable = el('button', '', '启用')
        enable.dataset.icon = 'play'
        enable.onclick = function () {
          adapterAction('/api/adapters/toggle', { url: entry.url, enabled: true })
        }
        actions.appendChild(enable)
      }
      const edit = el('button', '', '编辑')
      edit.dataset.icon = 'edit'
      edit.onclick = function () {
        openAdapterDialog(entry.url)
      }
      actions.appendChild(edit)
      const remove = el('button', 'danger', '删除')
      remove.dataset.icon = 'trash'
      remove.onclick = function () {
        adapterAction('/api/adapters/remove', { url: entry.url })
      }
      actions.appendChild(remove)
      item.appendChild(actions)

      list.appendChild(item)
    })
    box.appendChild(list)
  }
  function adapterProtocolLabel(url) {
    if (url.startsWith('ws://') || url.startsWith('wss://')) return 'OneBot11'
    if (url.startsWith('ovo://')) return 'OlivOS（ovo）'
    if (url.startsWith('satori://')) return 'Satori'
    if (url.startsWith('qqguild_public://')) return '官方QQ（公有）'
    if (url.startsWith('qqguild_private://')) return '官方QQ（私有）'
    if (url.startsWith('kook://')) return 'KOOK'
    if (url.startsWith('telegram://')) return 'Telegram'
    if (url.startsWith('email://')) return '邮件'
    if (url.startsWith('yunhu://')) return '云湖'
    return '未知协议'
  }
  function maskAdapterUrl(url, index) {
    try {
      if (/^wss?:\/\//i.test(url)) return new URL(url).host
    } catch {}
    return `连接 ${index + 1}`
  }
  return renderAdapters
}
