const params = new URLSearchParams(location.search)
const pkg = params.get('pkg_name') || '默认包'
const pkgName = pkg === '默认包' ? '' : pkg
const draftKey = 'redreply-draft:' + pkgName
const readPackage = () => UI.api('read_one_pkg?pkg_name=' + encodeURIComponent(pkgName))
// JSON 字段的排列顺序不影响脚本内容。
function sameContent(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b))
    return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && sameContent(a[k], b[k]))
  )
}
const clone = (value) => JSON.parse(JSON.stringify(value))

mountEditor({
  data: () => ({
    pkg,
    items: [],
    index: -1,
    serial: 0,
    base: null,
    dirty: false,
    focus: false,
    sorting: false,
    ready: false,
    write: false,
    busy: false,
    error: '',
    query: '',
    visibleCount: 80,
    dragIndex: -1,
    removed: null,
    times: [],
    types: [
      '群聊触发',
      '私聊触发',
      '群、私聊触发',
      '事件触发',
      '框架初始化',
      'CRON定时器',
      '脚本错误',
      '群成员增加',
      '网络触发',
      '内容过滤',
      '延迟触发',
    ],
    modes: ['完全匹配', '正则匹配', '模糊匹配', '前缀匹配'],
  }),
  computed: {
    listed() {
      const q = this.query.toLowerCase()
      return this.items.flatMap((s, i) =>
        !q ||
        [s.name, s.content.关键词].some((v) =>
          String(v ?? '')
            .toLowerCase()
            .includes(q),
        )
          ? [{ s, i }]
          : [],
      )
    },
    current() {
      return this.items[this.index]
    },
    content() {
      return this.current?.content
    },
    keyword() {
      const type = this.content?.触发方式
      if (['框架初始化', '脚本错误', '群成员增加', '内容过滤'].includes(type)) return ''
      return type === 'CRON定时器' ? 'CRON 表达式' : type === '网络触发' ? '请求路径' : '关键词'
    },
    match() {
      return ['群聊触发', '私聊触发', '群、私聊触发', '网络触发', '延迟触发'].includes(this.content?.触发方式)
    },
    url() {
      // 原路由会合并空路径段，网络触发又按表单解码。用空键值对表示默认包，
      // 将关键词余下的斜杠一并编码，保留末尾的斜杠。
      const path = String(this.content.关键词 || '').replace(/^\//, '')
      return '/redlang/user/' + (encodeURIComponent(pkgName) || '=') + '/' + encodeURIComponent(path)
    },
  },
  watch: {
    query() {
      this.visibleCount = 80
      if (this.$refs.list) this.$refs.list.scrollTop = 0
    },
    items: {
      deep: true,
      handler() {
        if (!this.ready || !this.write) return
        this.dirty = true
        clearTimeout(this.timer)
        this.timer = setTimeout(this.persist, 450)
      },
    },
  },
  mounted() {
    document.title = pkg + ' · 红色问答'
    this.load()
    window.addEventListener('popstate', (event) => {
      if (!this.ready) return
      // 先退出模态层。隐藏编辑器前必须关闭 dialog，否则列表仍然无法点击。
      if (this.panel) {
        const dialog = this.panel
        this.panel = null
        dialog.close()
        const action = this.afterPanel
        this.afterPanel = null
        action?.()
        return
      }
      if (event.state?.scriptPanel) {
        if (this.current !== this.panelOwner) return history.back()
        return this.showPanel(event.state.scriptPanel, false)
      }
      if (!event.state?.scriptView) return this.showList()
      // 移除脚本后，相同序号可能已经指向另一条脚本。
      if (!this.current || this.current !== this.openedScript) {
        UI.toast('原脚本已移除，请从列表重新选择')
        return history.back()
      }
      this.focus = true
      this.rememberScript()
    })
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        this.save()
      }
    })
    window.addEventListener('beforeunload', (e) => {
      if (this.dirty) {
        this.persist()
        e.preventDefault()
        e.returnValue = ''
      }
    })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.dirty) this.persist()
    })
  },
  methods: {
    icon: UI.icon,
    showPanel(name, push = true) {
      const dialog = name === 'settings' ? UI.settings(this.write) : this.$refs[name]
      if (!dialog.open) dialog.showModal()
      this.panel = dialog
      this.panelOwner = this.current
      if (push) history.pushState({ ...history.state, scriptPanel: name }, '')
      // Esc 和偏好页关闭按钮由浏览器直接关闭弹窗，同步移除弹窗历史。
      dialog.addEventListener(
        'close',
        () => {
          if (this.panel === dialog && !dialog.open) history.back()
        },
        { once: true },
      )
    },
    closePanel(action) {
      this.afterPanel = action
      history.back()
    },
    back() {
      if (history.state?.scriptView) return history.back()
      if (this.focus && matchMedia('(max-width:760px)').matches) {
        this.showList()
        history.replaceState(null, '', this.listURL())
      } else if (document.referrer === new URL('/redlang/', location.href).href && history.length > 1) {
        history.back()
      } else location.href = '/redlang/'
    },
    listURL() {
      return location.pathname + '?pkg_name=' + encodeURIComponent(pkgName)
    },
    rememberScript() {
      this.openedScript = this.current
      const url = this.listURL() + '&index=' + this.index
      if (location.pathname + location.search !== url) history.replaceState(history.state, '', url)
    },
    showList() {
      this.focus = false
      this.$nextTick(() => {
        const list = this.$refs.list
        if (list && this.listTop != null) list.scrollTop = this.listTop
      })
    },
    moreScripts() {
      this.visibleCount += 80
    },
    scrollList({ target }) {
      if (
        target.scrollTop &&
        target.scrollTop + target.clientHeight >= target.scrollHeight - 320 &&
        this.visibleCount < this.listed.length
      )
        this.moreScripts()
    },
    openScript(index, reuse = true) {
      if (!this.focus && matchMedia('(max-width:760px)').matches) {
        this.listTop = this.$refs.list?.scrollTop || 0
        history.pushState({ scriptView: true }, '', this.listURL() + '&index=' + index)
      }
      this.select(index, true, reuse && index === this.index)
    },
    async load() {
      this.error = ''
      try {
        this.write = await UI.access()
        const data = await readPackage()
        if (!Array.isArray(data) || data.some((s) => !s?.content)) throw Error('脚本包数据异常')
        this.base = data
        let saved = null
        if (this.write) {
          try {
            saved = JSON.parse(sessionStorage.getItem(draftKey))
          } catch {}
        }
        const restore = saved && confirm('发现本标签页未提交的草稿。恢复草稿？取消将放弃本机草稿。')
        if (!restore && saved) sessionStorage.removeItem(draftKey)
        this.items = restore ? saved.items : clone(data)
        if (restore) {
          this.base = saved.base
        }
        await this.$nextTick()
        this.ready = true
        this.dirty = !!restore
        let target = restore ? saved.index : Number(params.get('index'))
        let focus = restore ? saved.focus : params.has('index')
        const fragment = new URLSearchParams(location.hash.slice(1))
        const expected = fragment.get('name')
        if (!restore && expected !== null) {
          // 最近编辑的脚本可能已被重新排序。重名或已改名时由用户重新选择。
          const matches = this.items.map((s, i) => (s.name === expected ? i : -1)).filter((i) => i >= 0)
          if (matches.length === 1) target = matches[0]
          else {
            this.index = -1
            this.error = '无法唯一确定原脚本，请从列表重新选择。'
            return
          }
        }
        if (this.items.length) this.select(this.items[target] ? target : 0, !!focus)
        if (restore && saved.cursor) {
          await this.$nextTick()
          const el = this.$refs.editor?.$refs.inputLayer
          if (el) {
            el.setSelectionRange(saved.cursor.start, saved.cursor.end)
            el.scrollTop = saved.cursor.top
          }
        }
        // 刷新保留当前层级，避免自动返回时跳过从首页直接打开的编辑器。
        const panel = history.state?.scriptPanel
        if (panel) {
          await this.$nextTick()
          if (
            panel === 'settings' ||
            (this.current && (panel === 'rule' || (panel === 'actions' && this.write)))
          ) {
            this.showPanel(panel, false)
          } else {
            history.replaceState(null, '', this.listURL())
          }
        }
        if (this.write && params.has('new')) {
          params.delete('new')
          history.replaceState(null, '', location.pathname + (params.size ? '?' + params : ''))
          if (!restore) this.add()
        }
        if (restore && !sameContent(this.base, data))
          this.error = '线上版本已变化，提交前请先复制要保留的内容。'
      } catch (e) {
        this.error = e.message
      }
    },
    persist() {
      if (!this.write || !this.dirty) return
      try {
        const el = this.$refs.editor?.$refs.inputLayer
        const cursor = el ? { start: el.selectionStart, end: el.selectionEnd, top: el.scrollTop } : null
        sessionStorage.setItem(
          draftKey,
          JSON.stringify({
            items: this.items,
            base: this.base,
            index: this.index,
            focus: this.focus,
            cursor,
          }),
        )
      } catch {
        this.error = '无法在本机暂存，请在离开前保存或复制脚本。'
      }
    },
    select(index, focus = true, reuse = false) {
      if (this.focus && !focus && history.state?.scriptView) history.back()
      this.index = index
      if (!reuse) {
        this.serial++
        this.times = []
      }
      this.focus = focus
      if (focus && history.state?.scriptView) this.rememberScript()
      if (
        this.write &&
        this.current &&
        !this.dirty &&
        this.base[index] &&
        (focus || matchMedia('(min-width:761px)').matches)
      )
        UI.store('recent', JSON.stringify({ pkg, index, name: this.current.name }))
    },
    add() {
      const suffix = Array.from({ length: 4 }, () => 1 + Math.floor(Math.random() * 9)).join('')
      const entry = {
        name: 'script_' + suffix,
        description: 'code_description',
        content: { code: 'hello\n', 关键词: '222', 匹配方式: '完全匹配', 触发方式: '群聊触发' },
      }
      this.items.push(entry)
      this.query = ''
      this.openScript(this.items.length - 1)
      this.$nextTick(() => this.showPanel('rule'))
    },
    remove() {
      this.removed = { index: this.index, item: this.items.splice(this.index, 1)[0] }
      if (this.items.length < 2) this.sorting = false
      this.select(Math.min(this.index, this.items.length - 1), false)
    },
    undoRemove() {
      this.items.splice(this.removed.index, 0, this.removed.item)
      this.openScript(this.removed.index, false)
      this.removed = null
    },
    move(from, to) {
      if (!this.write || this.busy || from < 0 || from === to) return
      const current = this.current
      this.items.splice(to, 0, this.items.splice(from, 1)[0])
      this.index = this.items.indexOf(current)
    },
    async save() {
      if (!this.write || !this.dirty || this.busy) return
      if (
        (this.removed ||
          this.base.length > this.items.length ||
          this.items.some((s) => s.content.触发方式 === '框架初始化')) &&
        !confirm('将保存整个包，移除的脚本无法再撤销，并可能执行初始化。继续？')
      )
        return
      this.busy = true
      this.error = ''
      try {
        const data = clone(this.items)
        const expected = data.map((s) => ({ ...s, pkg_name: pkgName }))
        await UI.saveChecked('save_one_pkg', { pkg_name: pkgName, data }, async () =>
          sameContent(await readPackage(), expected),
        )
        this.base = expected
        this.removed = null
        this.dirty = false
        try {
          sessionStorage.removeItem(draftKey)
        } catch {}
        if (this.current)
          UI.store('recent', JSON.stringify({ pkg, index: this.index, name: this.current.name }))
        UI.toast('脚本包已保存')
      } catch (e) {
        this.error = e.message
        this.persist()
      } finally {
        this.busy = false
      }
    },
    async checkCron() {
      const value = this.content.关键词
      try {
        const list = await UI.api('test_cron?key=' + encodeURIComponent(value))
        if (value === this.content.关键词) this.times = list.length ? list : ['没有下次触发时间']
      } catch {
        this.times = ['校验失败，请检查表达式或网络']
      }
    },
    visit(e) {
      if (!confirm('打开地址将触发已保存的脚本，继续？')) e.preventDefault()
    },
  },
})
