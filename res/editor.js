// 复用本地 Vue 与现有的单文件组件加载器。
async function mountEditor(options) {
  try {
    const component = await window['vue3-sfc-loader'].loadModule('./custom_editor.vue', {
      moduleCache: { vue: Vue },
      async getFile(url) {
        const response = await fetch(url)
        if (!response.ok) throw Error('编辑器加载失败')
        return response.text()
      },
      addStyle(css) {
        const style = document.createElement('style')
        style.textContent = css
        document.head.appendChild(style)
      },
    })
    Vue.createApp(options)
      .component('CustomEditor', component.default || component)
      .component('DebugResult', DebugResult)
      .mount('#app')
  } catch (error) {
    const node = document.getElementById('app')
    node.textContent = '编辑器加载失败 · ' + error.message
    node.removeAttribute('v-cloak')
  }
}

// 调试允许在等待响应时继续编辑。保留本次请求的内容，避免将旧结果关联到新代码。
async function runDebug(editor, context, send = false) {
  const code = editor.modelValue ?? ''
  const result = { code, context: JSON.stringify(context), send }
  try {
    const data = await UI.api(send ? 'run_code' : 'run_code_and_ret', { ...context, content: code })
    result.text = send ? '已提交，请查看运行日志。' : data || '（空结果）'
  } catch (error) {
    result.failed = true
    result.text = error.message
    // textarea 以 LF 计算选择范围，文件中的 CRLF 仍应原样提交给解释器。
    if (!send) result.location = editor.errorLocation(code.replace(/\r\n?/g, '\n'), error.message)
  }
  return result
}

const DebugResult = {
  props: ['result', 'code', 'context', 'busy'],
  emits: ['locate'],
  watch: {
    result: {
      flush: 'post',
      handler(result) {
        if (
          !result ||
          this.stale ||
          document.activeElement.matches('textarea, input') ||
          document.querySelector('dialog[open]')
        )
          return
        const output = this.$el
        // 长输出先展示状态与错误开头，避免滚到最后一行。
        const room = window.innerHeight
        const target = output.offsetHeight > room ? output.querySelector('.debug-state') : output
        target?.scrollIntoView({ block: 'nearest' })
      },
    },
  },
  computed: {
    stale() {
      return this.result.code !== this.code || this.result.context !== JSON.stringify(this.context)
    },
  },
  template: `
    <div class="debug-output" role="status">
      <span v-if="busy">正在执行…</span>
      <template v-else-if="result">
        <div class="debug-state">
          <strong :class="{failed:result.failed}">{{result.failed ? '运行失败' : result.send ? '已提交' : '运行完成'}}</strong>
          <button v-if="!stale && result.location" @click="$emit('locate',result.location)">
            定位第 {{result.location.line}} 行
          </button>
        </div>
        <small v-if="stale" class="outdated">内容已更改，以下为上次运行结果</small>
        <pre>{{result.text}}</pre>
      </template>
      <span v-else>等待运行</span>
    </div>`,
}

// 两个全局脚本页面使用相同的只读和离开提示。
function mountGlobalEditor(title, key, warning) {
  mountEditor({
    data: () => ({ code: '', base: '', write: false, ready: false, busy: false, error: '' }),
    async mounted() {
      try {
        this.write = await UI.access()
        UI.shell(title, 'code', { write: this.write, back: '/redlang/', nav: false })
        this.base = this.code = await UI.api('get_' + key)
        this.ready = true
      } catch (e) {
        this.error = '读取失败 · ' + e.message
      }
      window.onbeforeunload = (e) => {
        if (this.ready && this.code !== this.base) {
          e.preventDefault()
          e.returnValue = ''
        }
      }
    },
    methods: {
      async save() {
        if (!this.write || this.busy || !this.ready || !confirm(warning)) return
        this.busy = true
        this.error = ''
        const data = this.code
        try {
          await UI.saveChecked('set_' + key, { data }, async () => (await UI.api('get_' + key)) === data)
          this.base = data
          UI.toast('已保存')
        } catch (e) {
          this.error = e.message
        } finally {
          this.busy = false
        }
      },
    },
  })
}
