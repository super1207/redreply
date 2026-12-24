const library = Vue.createApp({
  data: () => ({
    write: false,
    ready: false,
    busy: false,
    problem: '',
    error: '',
    query: '',
    search: false,
    packages: [],
    banned: [],
    recent: null,
    selected: '',
    name: '',
    playing: false,
    model: UI.read('live2d') === 'on',
  }),
  computed: {
    results() {
      const q = this.query.toLowerCase()
      return this.packages.filter((name) => name.toLowerCase().includes(q))
    },
  },
  mounted() {
    this.restoreList()
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) this.restoreList()
    })
    if (this.model && matchMedia('(min-width:820px)').matches) this.loadModel()
  },
  methods: {
    async restoreList() {
      let saved
      try {
        if (history.state?.scriptList) {
          const value = JSON.parse(sessionStorage.getItem('redreply-script-list'))
          if (value?.id === history.state.scriptList) saved = value
        }
      } catch {}
      await this.load()
      if (!this.ready || !saved || saved.write !== this.write) return
      this.search = saved.search
      this.query = saved.query
      await this.$nextTick()
      window.scrollTo(0, saved.top)
    },
    toggleSearch() {
      this.query = ''
      this.search = !this.search
      if (this.search) this.$nextTick(() => this.$refs.search.focus())
    },
    rememberList() {
      try {
        const id = Date.now()
        history.replaceState({ scriptList: id }, '')
        sessionStorage.setItem(
          'redreply-script-list',
          JSON.stringify({
            id,
            write: this.write,
            search: this.search,
            query: this.query,
            top: scrollY,
          }),
        )
      } catch {}
    },
    icon: UI.icon,
    url(pkg, index, name) {
      return (
        'pkg_edit.html?pkg_name=' +
        encodeURIComponent(pkg) +
        (index == null ? '' : '&index=' + index + '#name=' + encodeURIComponent(name ?? ''))
      )
    },
    async load() {
      this.error = ''
      try {
        const write = await UI.access()
        if (!document.querySelector('.mast')) UI.shell('红色问答', 'code', { write })
        else if (this.write !== write) return location.reload()
        this.write = write
        const [names, banned, version] = await Promise.all([
          UI.api('get_all_pkg_name'),
          UI.api('get_ban_pkgs'),
          UI.api('get_version'),
        ])
        document.getElementById('app-version').textContent = version
        this.banned = banned
        this.packages = ['默认包', ...names]
        this.recent = null
        try {
          const recent = JSON.parse(UI.read('recent', 'null'))
          if (write && recent && this.packages.includes(recent.pkg)) this.recent = recent
        } catch {}
        this.ready = true
      } catch (e) {
        this.error = e.message
      }
    },
    manage(name) {
      this.problem = ''
      this.selected = name
      this.$refs.menu.showModal()
    },
    nameDialog(name) {
      this.$refs.add.close()
      this.$refs.menu.close()
      this.selected = this.name = name
      this.problem = ''
      this.$refs.rename.showModal()
    },
    async change(path, body) {
      if (this.busy) return
      this.busy = true
      try {
        if (path === 'save_one_pkg' && (await UI.api('get_all_pkg_name')).includes(body.pkg_name))
          throw Error('包名已存在，请更换名称')
        await UI.api(path, body)
        this.$refs.rename.close()
        this.$refs.menu.close()
        this.query = ''
        await this.load()
        UI.toast('操作成功')
      } catch (e) {
        this.problem = e.message
      } finally {
        this.busy = false
      }
    },
    submitName() {
      const name = this.name.trim()
      if (!name || /[\\/:*?"<>|\x00-\x1f]|[.]$/.test(name)) {
        this.problem = '请输入有效的包名，不能包含路径符号或以句点结尾'
        return
      }
      if (this.packages.includes(name)) {
        this.problem = '包名已存在'
        return
      }
      if (this.selected) this.change('rename_one_pkg', { old_pkg_name: this.selected, new_pkg_name: name })
      else this.change('save_one_pkg', { pkg_name: name, data: [] })
    },
    remove() {
      if (confirm(`删除「${this.selected}」及全部包内文件？此操作无法撤销，建议先导出当前版本。`))
        this.change('del_one_pkg', { pkg_name: this.selected })
    },
    toggleBan() {
      const banned = !this.banned.includes(this.selected)
      if (!banned || confirm(`停用「${this.selected}」？将暂停响应事件并保留文件。`))
        this.change('set_ban_pkg', { pkg_name: this.selected, banned })
    },
    async download() {
      this.busy = true
      const name = this.selected === '默认包' ? '' : this.selected
      try {
        const res = await fetch('/redlang/api/download_pkg?pkg_name=' + encodeURIComponent(name))
        if (!res.ok || !res.headers.has('content-disposition')) throw Error('导出失败，请检查包大小和日志')
        const url = URL.createObjectURL(await res.blob())
        const a = document.createElement('a')
        a.href = url
        a.download = (name || 'default') + '.red.7z'
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 60000)
      } catch (e) {
        this.problem = e.message
      } finally {
        this.busy = false
      }
    },
    async music() {
      const audio = document.getElementById('music')
      if (!audio.src) audio.src = 'https://files.catbox.moe/ij0viz.mp3'
      try {
        if (audio.paused) await audio.play()
        else audio.pause()
        this.playing = !audio.paused
      } catch {
        UI.toast('无法播放背景音乐')
      }
    },
    toggleModel() {
      if (UI.store('live2d', this.model ? 'off' : 'on')) location.reload()
    },
    async loadModel() {
      document.body.insertAdjacentHTML(
        'beforeend',
        '<div class="pio-container right"><div class="pio-action"></div><canvas id="pio" width="200" height="200"></canvas></div>',
      )
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="live2d/pio.css">')
      try {
        for (const src of ['live2d/l2d.js', 'live2d/pio.js']) {
          await new Promise((resolve, reject) => {
            const el = document.createElement('script')
            Object.assign(el, { src, onload: resolve, onerror: reject })
            document.body.append(el)
          })
        }
        new Paul_Pio({
          mode: 'draggable',
          hidden: false,
          content: { welcome: ['欢迎使用红色问答'], link: 'https://github.com/super1207/redreply' },
          model: [1, 2, 3].map((n) => `live2d/models/pio/model${n}.json`),
        })
      } catch {
        UI.toast('看板娘加载失败')
      }
    },
  },
})
library.mount('#app')
