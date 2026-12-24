// 两类日志共用筛选和行布局。运行日志按接收顺序追加，框架日志按最新在前展示。
class LogView {
  constructor(box, pause) {
    this.box = box
    this.keyword = document.getElementById('filter')
    this.level = document.getElementById('level')
    this.records = []
    const menu = document.createElement('button')
    menu.className = 'icon'
    menu.setAttribute('aria-label', '复制与导出日志')
    menu.title = '复制与导出日志'
    menu.innerHTML = UI.icon('more')
    menu.onclick = () => this.exportMenu()
    box.parentElement.querySelector('.log-options').append(menu)
    this.empty = document.createElement('p')
    this.empty.className = 'log-empty'
    this.empty.setAttribute('role', 'status')
    this.empty.textContent = '暂无匹配的日志'
    this.keyword.oninput = this.level.onchange = () => this.render()
    this.box.addEventListener(
      'toggle',
      (e) => {
        if (e.target.open) pause()
      },
      true,
    )
  }
  static parse(text) {
    const match =
      /^(?:(\d{4}-\d{2}-\d{2} \d\d:\d\d:\d\d(?:\.\d+)?)\s+)?(info|warn(?:ing)?|error|debug|trace|fatal)\s*[:：]\s?/i.exec(
        text,
      )
    if (!match) return { time: '', level: '', message: text }
    return {
      raw: text,
      time: match[1] || '',
      level: match[2].toUpperCase().replace('WARNING', 'WARN'),
      message: text.slice(match[0].length),
    }
  }
  format(record) {
    return (
      record.raw ??
      [record.time, record.level.toUpperCase(), record.target, record.message].filter(Boolean).join(' ')
    )
  }
  async copy(text, dialog) {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // 局域网 HTTP 页面可能没有 Clipboard API。
      const field = document.createElement('textarea')
      field.value = text
      field.readOnly = true
      field.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
      const previous = document.activeElement
      ;(dialog || document.body).append(field)
      field.select()
      let copied = false
      try {
        copied = document.execCommand('copy')
      } catch {}
      field.remove()
      previous?.focus({ preventScroll: true })
      if (!copied) {
        if (dialog?.open) dialog.close()
        UI.toast('浏览器未允许复制，请导出文本文件')
        return
      }
    }
    if (dialog?.open) dialog.close()
    UI.toast('日志已复制')
  }
  exportMenu() {
    // 打开菜单时固定结果，避免用户确认范围后被新消息改变。
    const rows = this.records.filter((r) => this.matches(r))
    if (!rows.length) return UI.toast('没有可导出的日志')
    const content = rows.map((r) => this.format(r)).join('\n')
    const dialog = document.createElement('dialog')
    dialog.setAttribute('aria-label', '复制与导出日志')
    dialog.innerHTML =
      '<div class="line"><h2>复制与导出</h2><button class="dismiss" aria-label="关闭"></button></div>' +
      '<p class="hint"></p><div class="actions"><button data-icon="copy" data-copy>复制全部结果</button><button class="primary" data-icon="download">导出 TXT</button></div>'
    dialog.querySelector('p').textContent =
      '当前筛选结果共 ' + rows.length + ' 条，含完整时间和多行内容。分享前请检查隐私信息。'
    dialog.querySelector('.dismiss').onclick = () => dialog.close()
    dialog.querySelector('[data-copy]').onclick = () => this.copy(content, dialog)
    dialog.querySelector('.primary').onclick = () => {
      const a = document.createElement('a')
      const blob = new Blob(['\uFEFF', content, '\n'], { type: 'text/plain;charset=utf-8' })
      a.href = URL.createObjectURL(blob)
      a.download =
        'RedReply-' +
        (this.box.id === 'stream' ? '运行日志' : '框架日志') +
        '-' +
        new Date().toISOString().replace(/[:.]/g, '-') +
        '.txt'
      dialog.append(a)
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 60000)
      dialog.close()
    }
    dialog.onclose = () => dialog.remove()
    document.body.append(dialog)
    dialog.showModal()
  }
  matches(row) {
    const level = this.level.value
    const term = this.keyword.value.trim().toLowerCase()
    return (
      (!level || row.level.toUpperCase() === level) &&
      (!term ||
        [row.message, row.time, row.target, row.level].some((value) => value?.toLowerCase().includes(term)))
    )
  }
  row(record) {
    const { time, level, target, message } = record
    const details = document.createElement('details')
    const summary = document.createElement('summary')
    const tag = document.createElement('b')
    const clock = document.createElement('time')
    const body = document.createElement('span')
    const kind = level.toUpperCase()
    details.dataset.level = kind
    clock.textContent = time.includes(' ') ? time.split(' ')[1].split('.')[0] : time
    clock.title = time
    tag.textContent = kind || '—'
    if (target) {
      const source = document.createElement('small')
      source.textContent = target + ' · '
      body.append(source)
    }
    body.append(message)
    summary.append(clock, tag, body)
    details.append(summary)
    const footer = document.createElement('div')
    footer.className = 'log-detail'
    const meta = document.createElement('small')
    meta.textContent = time
    const copy = document.createElement('button')
    copy.dataset.icon = 'copy'
    copy.textContent = '复制此条'
    copy.onclick = () => this.copy(this.format(record))
    footer.append(meta, copy)
    details.append(footer)
    return details
  }
  render() {
    this.box.replaceChildren(...this.records.filter((r) => this.matches(r)).map((r) => this.row(r)))
    if (!this.box.childElementCount) this.box.append(this.empty)
    this.box.scrollTop = this.box.id === 'stream' ? this.box.scrollHeight : 0
  }
  // 合并同一帧内的消息，只更新末尾和超过上限的记录。
  append(records) {
    const fragment = document.createDocumentFragment()
    for (const record of records) {
      this.records.push(record)
      if (this.matches(record)) fragment.append(this.row(record))
    }
    this.empty.remove()
    this.box.append(fragment)
    while (this.records.length > 500) {
      if (this.matches(this.records.shift())) this.box.firstElementChild?.remove()
    }
    if (!this.box.childElementCount) this.box.append(this.empty)
    this.box.scrollTop = this.box.scrollHeight
  }
}
