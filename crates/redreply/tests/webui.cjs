// 从仓库根目录运行 cargo build -p redreply，然后在可加载 playwright 的 Node 环境下运行
// node --test crates/redreply/tests/webui.cjs。仅使用临时数据目录和本地回环地址。
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const net = require('node:net')
const path = require('node:path')
const os = require('node:os')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { setTimeout: sleep } = require('node:timers/promises')
const { chromium } = require('playwright')

async function start(dir) {
  const host = '127.0.0.1'
  const socket = net.createServer().listen(0, host)
  await once(socket, 'listening')
  const port = socket.address().port
  socket.close()
  await once(socket, 'close')
  const baseURL = `http://${host}:${port}`
  await fs.writeFile(
    path.join(dir, 'config.json'),
    JSON.stringify({
      web_host: host,
      web_port: port,
      ws_urls: [],
      not_open_browser: true,
    }),
  )
  const exe = process.platform === 'win32' ? 'redlang.exe' : 'redlang'
  const binary = path.resolve(process.env.CARGO_TARGET_DIR || 'target', 'debug', exe)
  await fs.access(binary)
  // 只测网页，避免应用在临时目录里启动独立的 Python 环境。
  const child = spawn(binary, [], {
    env: { ...process.env, PATH: dir, REDREPLY_PLUS_DIR: dir, REDREPLY_DISABLE_GUI: '1' },
    windowsHide: true,
    stdio: 'ignore',
  })
  const closed = once(child, 'close')
  return { baseURL, child, closed }
}

test('移动端管理台', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'redreply-ui-'))
  let app, browser
  try {
    const legacy = [
      {
        name: '问候',
        description: '原版脚本',
        content: { 触发方式: '群聊触发', 匹配方式: '完全匹配', 关键词: '你好', code: '你好！' },
      },
      {
        name: '帮助',
        description: '保留换行',
        content: { 触发方式: '私聊触发', 匹配方式: '前缀匹配', 关键词: '帮助', code: '第一行\r\n第二行' },
      },
    ]
    const folder = path.join(dir, 'pkg_dir', '旧版示例')
    await fs.mkdir(folder, { recursive: true })
    await fs.writeFile(path.join(folder, 'script.json'), JSON.stringify(legacy))
    app = await start(dir)
    const { baseURL, child } = app
    const ready = baseURL + '/redlang/api/get_all_pkg_name'
    for (let i = 0; i < 120; i++) {
      assert.equal(child.exitCode, null, '应用提前退出')
      if ((await fetch(ready).catch(() => null))?.ok) break
      await sleep(250)
    }
    assert.deepEqual((await (await fetch(ready)).json()).data, ['旧版示例'])
    browser = await chromium.launch({ channel: 'msedge-beta', headless: true })
    const ctx = await browser.newContext({
      baseURL,
      viewport: { width: 320, height: 640 },
      isMobile: true,
      hasTouch: true,
    })
    ctx.setDefaultTimeout(8000)
    await ctx.route('**/*', (r) =>
      r
        .request()
        .url()
        .startsWith(baseURL + '/')
        ? r.continue()
        : r.abort(),
    )
    const errors = []
    ctx.on('page', (pg) => pg.on('pageerror', (e) => errors.push(e.message)))
    const p = await ctx.newPage()
    await t.test('直达插件页面和滚动后切换底栏时显示页头与筛选栏', async () => {
      await p.goto('/#plugins')
      await p.waitForSelector('#plugins .card')
      await p.reload()
      await p.waitForSelector('#plugins .card')
      assert.equal(await p.evaluate(() => scrollY), 0)
      const plugin = p.locator('#plugins .card').filter({ has: p.locator('a[href="/redlang/"]') })
      await plugin.getByText('运行管理', { exact: true }).click()
      for (const name of ['禁用插件', '临时停止']) {
        const action = plugin.getByRole('button', { name, exact: true })
        assert(await action.isVisible())
        assert(await action.evaluate((el) => getComputedStyle(el, '::before').maskImage !== 'none'))
      }
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320)
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
      await p.click('.dock [data-key=log]')
      await p.waitForSelector('#filter')
      assert.equal(await p.evaluate(() => scrollY), 0)
    })
    await p.goto('/')
    await p.waitForSelector('#plugins .card')
    assert.equal(new URL(p.url()).pathname, '/')
    await p.click('.dock [data-key=code]')
    await p.waitForSelector('.package')
    await p.click('[aria-label="工具与偏好"]')
    await p.selectOption('[data-option=shape]', 'round')
    await p.click('[data-close]')
    await p.goto('/redlang/pkg_edit.html?new=1')
    const properties = p.locator('dialog[open]')
    await properties.waitFor()
    assert.match(await properties.getByLabel('脚本名').inputValue(), /^script_[1-9]{4}$/)
    assert.equal(await properties.getByLabel('触发方式').inputValue(), '群聊触发')
    assert.equal(await properties.getByLabel('关键词').inputValue(), '222')
    assert.equal(await properties.getByLabel('匹配方式').inputValue(), '完全匹配')
    await p.getByText('返回编辑器', { exact: true }).click()
    assert.equal(await p.getAttribute('html', 'data-shape'), 'round')
    const input = 'textarea.input-layer'
    const save = async (page) => page.getByRole('button', { name: '保存', exact: true }).click()
    assert.equal(await p.inputValue(input), 'hello\n')
    await p.fill(input, '示例脚本')
    await save(p)
    await p.getByText('已保存', { exact: true }).waitFor()
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    const savedPkg = await (await fetch(baseURL + '/redlang/api/read_one_pkg?pkg_name=')).json()
    assert.equal(savedPkg.data[0].content.code, '示例脚本')
    await t.test('保存响应丢失时回读确认，不重复提交', async () => {
      let requests = 0
      await p.route('**/redlang/api/save_one_pkg', async (route) => {
        requests++
        await route.fetch()
        await route.abort()
      })
      await p.fill(input, '响应丢失')
      await save(p)
      await p.getByText('已保存', { exact: true }).waitFor()
      assert.equal(requests, 1)
      await p.unroute('**/redlang/api/save_one_pkg')
    })
    // 通过编辑器给出的地址访问，验证空包名、中文和末尾斜杠都能被保留。
    for (const pkg_name of ['', '测试包']) {
      const data = [
        {
          name: '网络页面',
          content: { 触发方式: '网络触发', 匹配方式: '完全匹配', 关键词: '/页面/', code: '网页成功' },
        },
      ]
      await p.evaluate((body) => UI.api('save_one_pkg', body), { pkg_name, data })
      await p.goto('/redlang/pkg_edit.html?index=0&pkg_name=' + encodeURIComponent(pkg_name))
      await p.click('.rule')
      const href = await p.getAttribute('dialog[open] a', 'href')
      assert.equal(await (await fetch(baseURL + href)).text(), '网页成功')
    }
    const readPkg = (pkg) =>
      p.evaluate((name) => UI.api('read_one_pkg?pkg_name=' + encodeURIComponent(name)), pkg)
    const writePkg = (pkg_name, data) =>
      p.evaluate((body) => UI.api('save_one_pkg', body), { pkg_name, data })
    const sample = (name, code) => ({
      name,
      content: { 触发方式: '群聊触发', 匹配方式: '完全匹配', 关键词: name, code },
    })
    await t.test('旧版脚本包可筛选、修改和重读，其他脚本保持原样', async () => {
      await p.goto('/redlang/')
      await p.click('[aria-label=搜索]')
      await p.fill('[aria-label=筛选脚本包]', '旧版')
      assert.equal(await p.locator('.package').count(), 1)
      await p.locator('.package a').click()
      await p.locator('aside .script button').first().click()
      assert.equal(await p.inputValue(input), '你好！')
      await p.fill(input, '欢迎！')
      const request = p.waitForRequest('**/save_one_pkg')
      await save(p)
      assert.deepEqual(Object.keys((await request).postDataJSON()).sort(), ['data', 'pkg_name'])
      await p.getByText('已保存', { exact: true }).waitFor()
      const expected = legacy.map((s) => ({ ...s, pkg_name: '旧版示例' }))
      expected[0].content.code = '欢迎！'
      assert.deepEqual(await readPkg('旧版示例'), expected)
      await p.goBack()
      await p.waitForSelector('aside .script')
      await p.goBack()
      await p.waitForSelector('[aria-label=筛选脚本包]')
      assert.equal(await p.inputValue('[aria-label=筛选脚本包]'), '旧版')
    })
    await t.test('空包只显示新增入口，单条脚本隐藏排序，返回逐层关闭弹窗', async () => {
      await writePkg('空包', [])
      await p.goto('/redlang/pkg_edit.html?pkg_name=' + encodeURIComponent('空包'))
      const add = p.getByRole('button', { name: '新增脚本', exact: true })
      const sort = p.getByRole('button', { name: '排序', exact: true })
      const query = p.locator('[aria-label=查找包内脚本]')
      await add.waitFor()
      assert.equal(await sort.count(), 0)
      assert.equal(await query.count(), 0)
      await add.tap()
      await p.getByText('脚本属性', { exact: true }).waitFor()
      await p.goBack()
      await p.waitForSelector(input)
      assert.equal(await p.locator('dialog:modal').count(), 0)
      await p.fill(input, '第一条')
      await save(p)
      await p.getByText('已保存', { exact: true }).waitFor()
      for (const selector of ['.rule', '[aria-label=脚本操作]', '[aria-label=工具与偏好]']) {
        await p.locator(selector).tap()
        await p.waitForSelector('dialog:modal')
        await p.goBack()
        await p.waitForSelector('dialog:modal', { state: 'detached' })
        await p.locator(input).tap()
        assert.equal(await p.inputValue(input), '第一条')
        await p.goBack()
        await query.waitFor()
        assert.equal(await sort.count(), 0)
        await p.locator('.script button').first().tap()
      }
      await p.click('[aria-label=脚本操作]')
      await p.getByRole('button', { name: '新增脚本' }).click()
      await p.getByText('脚本属性', { exact: true }).waitFor()
      await p.keyboard.press('Escape')
      await p.waitForFunction(() => !history.state?.scriptPanel)
      await p.goBack()
      await sort.waitFor()
      assert.equal(await p.locator('.script').count(), 2)
    })
    await t.test('直接打开脚本时，属性弹窗可以返回、前进和刷新', async () => {
      await p.goto('/redlang/pkg_edit.html?index=0&pkg_name=' + encodeURIComponent('旧版示例'))
      const title = p.getByText('脚本属性', { exact: true })
      await p.click('.rule')
      await title.waitFor()
      await p.goBack()
      await title.waitFor({ state: 'hidden' })
      await p.goForward()
      await title.waitFor()
      await p.reload()
      await title.waitFor()
      await p.getByText('返回编辑器', { exact: true }).click()
      await p.locator(input).tap()
      assert.equal(await p.locator('dialog:modal').count(), 0)
    })
    await t.test('长列表按需加载，前进和返回保留筛选、滚动位置与未保存内容', async () => {
      await writePkg(
        '长列表',
        Array.from({ length: 150 }, (_, i) => sample('示例' + i, '内容')),
      )
      await p.goto('/redlang/pkg_edit.html?pkg_name=' + encodeURIComponent('长列表'))
      const rows = p.locator('aside .script')
      await rows.first().waitFor()
      assert((await rows.count()) < 150)
      await p.locator('aside').evaluate((el) => (el.scrollTop = el.scrollHeight))
      await rows.nth(120).waitFor()
      const term = '[aria-label=查找包内脚本]'
      await p.fill(term, '未命中')
      await p.getByText('清除筛选').click()
      await p.fill(term, '示例1')
      const item = rows.filter({ hasText: '示例130' })
      await item.scrollIntoViewIfNeeded()
      const top = () => p.locator('aside').evaluate((el) => el.scrollTop)
      const previous = await top()
      assert(previous > 0)
      await item.click()
      await p.fill(input, '未保存的内容')
      await p.goBack()
      await item.waitFor()
      assert.equal(await p.inputValue(term), '示例1')
      assert.equal(await top(), previous)
      await p.goForward()
      await p.waitForSelector(input)
      assert.equal(await p.inputValue(input), '未保存的内容')
      await p.click('[aria-label=返回]')
      await item.waitFor()
      assert.equal(await top(), previous)
    })
    await t.test('刷新后从本标签页恢复草稿，未保存时不修改原包', async () => {
      await writePkg('草稿示例', [sample('问候', '原文')])
      await p.goto('/redlang/pkg_edit.html?index=0&pkg_name=' + encodeURIComponent('草稿示例'))
      await p.fill(input, '尚未提交')
      await p.waitForFunction(() => sessionStorage.getItem('redreply-draft:草稿示例')?.includes('尚未提交'))
      const accept = (d) => d.accept()
      p.on('dialog', accept)
      try {
        await p.reload()
        await p.waitForSelector(input)
        assert.equal(await p.inputValue(input), '尚未提交')
        assert.equal((await readPkg('草稿示例'))[0].content.code, '原文')
        await save(p)
        await p.getByText('已保存', { exact: true }).waitFor()
        assert.equal((await readPkg('草稿示例'))[0].content.code, '尚未提交')
      } finally {
        p.off('dialog', accept)
      }
    })
    await t.test('移除后前进不会误开相邻脚本，撤销后回到原脚本', async () => {
      await writePkg('移除测试', [sample('待移除', '第一条'), sample('相邻脚本', '第二条')])
      await p.goto('/redlang/pkg_edit.html?pkg_name=' + encodeURIComponent('移除测试'))
      await p.locator('aside .script button').first().click()
      await p.click('[aria-label=脚本操作]')
      await p.getByText('移出脚本包').click()
      await p.waitForFunction(() => !history.state?.scriptView)
      await p.goForward()
      await p.getByText('原脚本已移除，请从列表重新选择').waitFor()
      await p.waitForFunction(() => !history.state?.scriptView)
      assert.equal(await p.locator(input).isVisible(), false)
      await p.getByText('撤销移除').click()
      await p.waitForSelector(input)
      assert.equal(await p.inputValue(input), '第一条')
    })
    await t.test('光标切换括号只更新当前配对，编辑后重新建立偏移', async () => {
      await p.goto('/redlang/debug.html')
      await p.fill(input, '【计算@【变量@值】】\n'.repeat(500))
      const result = await p.locator(input).evaluate((el) => {
        const first = document.querySelector('.highlight-layer').firstElementChild
        function pairAt(pos) {
          el.setSelectionRange(pos, pos)
          el.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }))
          return Array.from(CSS.highlights.get('script-pair') || [], (range) => range.toString())
        }
        const outer = pairAt(0)
        const inner = pairAt(4)
        const plain = pairAt(7)
        return {
          outer,
          inner,
          plain,
          reused: first === document.querySelector('.highlight-layer').firstElementChild,
        }
      })
      assert.deepEqual(result, { outer: ['【', '】'], inner: ['【', '】'], plain: [], reused: true })
      await p.fill(input, '🙂【发送者昵称】')
      await p.locator(input).press('ArrowLeft')
      assert.deepEqual(
        await p.evaluate(() =>
          Array.from(CSS.highlights.get('script-pair'), (range) => range.toString()).sort(),
        ),
        ['【', '】'],
      )
    })
    await t.test('脚本包菜单可关闭，最近编辑按名称定位重新排序的脚本', async () => {
      const data = [sample('甲', '甲'), sample('乙', '乙')]
      await writePkg('测试包', data)
      await p.goto('/redlang/pkg_edit.html?index=1&pkg_name=' + encodeURIComponent('测试包'))
      await p.waitForSelector(input)
      await p.goto('/redlang/')
      await p.click('[aria-label="测试包管理"]')
      const close = p.getByRole('button', { name: '关闭', exact: true })
      const rect = await close.boundingBox()
      assert(rect.width >= 44 && rect.height >= 44)
      await close.tap()
      assert.equal(await p.locator('dialog[open]').count(), 0)
      await writePkg('测试包', data.reverse())
      await p.locator('.hero a').click()
      assert.equal(await p.inputValue(input), '乙')
    })
    await t.test('全局过滤器与初始化器沿用原版读写接口', async () => {
      for (const name of ['filter', 'init']) {
        await p.goto('/redlang/gobal_' + name + '.html')
        await p.fill(input, '## 测试')
        p.once('dialog', (d) => d.accept())
        const req = p.waitForRequest('**/set_gobal_' + name + '_code')
        await save(p)
        assert.deepEqual((await req).postDataJSON(), { data: '## 测试' })
        await p.getByText('已保存', { exact: true }).waitFor()
        await p.reload()
        await p.waitForSelector(input + ':not([readonly])')
        assert.equal(await p.inputValue(input), '## 测试')
      }
    })
    await t.test('查找按字面匹配，全部替换可一次撤销和重做', async () => {
      await p.goto('/redlang/pkg_edit.html?index=0&pkg_name=' + encodeURIComponent('测试包'))
      const click = (name) => p.getByRole('button', { name, exact: true }).click()
      const original = '你好.$【发送者昵称】\n你好.$'
      await p.fill(input, original)
      await p.locator(input).press('Control+f')
      await p.fill('[aria-label=查找文本]', '你好.$')
      await click('上一个匹配')
      assert.equal(await p.innerText('.find-bar small'), '2 / 2')
      const portrait = p.viewportSize()
      await p.setViewportSize({ width: 480, height: 320 })
      const counter = await p.locator('.find-bar small').boundingBox()
      assert(counter.y + counter.height <= 320)
      await p.setViewportSize(portrait)
      await p.fill('[aria-label=替换文本]', '$&')
      p.once('dialog', (d) => d.accept())
      await click('全部替换')
      assert.equal(await p.inputValue(input), '$&【发送者昵称】\n$&')
      await click('关闭查找')
      await click('撤销')
      assert.equal(await p.inputValue(input), original)
      await click('重做')
      assert.equal(await p.inputValue(input), '$&【发送者昵称】\n$&')
      await click('查找')
      assert(await p.isVisible('[aria-label=查找文本]'))
      await click('关闭查找')
    })
    await t.test('调试按实际代码定位错误，修改后隐藏旧定位', async () => {
      await p.goto('/redlang/debug.html')
      const run = async (code) => {
        await p.fill(input, code)
        await p.getByRole('button', { name: '直接运行' }).click()
        await p.locator('.debug-state').waitFor()
      }
      const code = '【@原文##【\n】\n##【\n😀【计算@1+'
      await run(code)
      await p.getByText('定位第 4 行').click()
      assert.equal(await p.locator(input).evaluate((el) => el.selectionStart), code.indexOf('【计算'))
      await p.fill(input, '已修改')
      await p.waitForSelector('.outdated')
      assert.equal(await p.locator('.debug-state button').count(), 0)
      await run('【计算@1+】')
      await p.getByText('定位第 1 行').waitFor()
      await run('【计算@1】\n【计算@1+】')
      assert.equal(await p.locator('.debug-state button').count(), 0)
      await run('【计算@1+2】')
      assert.equal(await p.innerText('.debug-output pre'), '3')
    })
    await t.test('编辑长脚本时缩小可视区，末行和快捷栏可见', async () => {
      const previous = p.viewportSize()
      await p.goto('/redlang/debug.html')
      await p.fill(input, '示例\n'.repeat(500))
      await p.locator(input).press('Control+End')
      await p.setViewportSize({ width: 390, height: 308 })
      try {
        await p.waitForFunction(() => {
          const el = document.querySelector('textarea.input-layer')
          return (
            el.scrollHeight - el.scrollTop - el.clientHeight <= 1 &&
            document.querySelector('.shortcuts').getBoundingClientRect().bottom <= innerHeight + 1
          )
        })
        await p.keyboard.insertText('末行')
        assert((await p.inputValue(input)).endsWith('末行'))
      } finally {
        await p.setViewportSize(previous)
      }
    })
    await t.test('概览请求期间保存连接，结束后立即补读且不会重复提交', async () => {
      const page = await ctx.newPage()
      const url = 'ws://127.0.0.1:5700'
      let release,
        reads = 0,
        writes = 0
      const pending = new Promise((resolve) => {
        release = resolve
      })
      try {
        // 禁用这页的定时轮询，避免它掩盖操作后的刷新丢失。
        await page.addInitScript(() => {
          window.setInterval = () => 0
        })
        await page.route('**/api/overview', async (route) => {
          const first = ++reads === 1
          if (first) await pending
          const entries = first ? [] : [{ url, enabled: true }]
          const data = {
            version: 'test',
            plugins: [],
            menus: [],
            adapters: { entries, bots: [] },
            services: [],
          }
          await route.fulfill({ json: { retcode: 0, data } })
        })
        await page.route('**/api/adapters/add', async (route) => {
          writes++
          await route.fulfill({ json: { retcode: 0, data: null } })
        })
        const started = page.waitForRequest('**/api/overview')
        await page.goto('/#adapters')
        await started
        await page.click('#add')
        await page.fill('#adp-uri', url)
        const submitted = page.waitForRequest('**/api/adapters/add')
        await page.click('#adp-ok')
        assert.equal((await submitted).postDataJSON().url, url)
        await page.locator('#adapter-dialog').waitFor({ state: 'hidden' })
        await page.click('#reload')
        assert.equal(reads, 1)
        release()
        await page.locator('#adapters').getByText('127.0.0.1:5700').waitFor()
        assert.equal(writes, 1)
        assert.equal(reads, 2)
      } finally {
        release()
        await page.close()
      }
    })
    await t.test('折叠的邮件端口无效时自动展开并聚焦，保留已填内容', async () => {
      await p.goto('/#adapters')
      await p.click('#add')
      await p.selectOption('#adp-type', 'email')
      for (const name of ['email-user', 'email-pass', 'imap-server', 'smtp-server'])
        await p.fill('#adp-' + name, 'example')
      assert.equal(await p.isVisible('#adp-imap-port'), false)
      await p.click('#email-options summary')
      await p.fill('#adp-imap-port', '65536')
      await p.click('#email-options summary')
      await p.click('#adp-ok')
      assert.equal(await p.evaluate(() => document.activeElement.id), 'adp-imap-port')
      assert.equal(await p.getAttribute('#adp-imap-port', 'aria-invalid'), 'true')
      await p.fill('#adp-imap-port', '993')
      assert.equal(await p.innerText('#adp-error'), '')
      assert.equal(await p.inputValue('#adp-smtp-server'), 'example')
      await p.locator('#adapter-dialog').evaluate((el) => (el.scrollTop = el.scrollHeight))
      const close = await p.locator('#adp-cancel').boundingBox()
      assert(close.y >= 0 && close.height >= 44 && close.width >= 44)
      await p.click('#adp-cancel')
    })
    await t.test('配置修改才提示离开，恢复原值、保存或清空成功后解除，失败仍保留提醒', async () => {
      const formPage = await ctx.newPage()
      const dirty = () =>
        formPage.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
      try {
        await formPage.setViewportSize({ width: 320, height: 568 })
        for (const [plugin, field] of [
          ['mqtt', 'client_id'],
          ['pgsql', 'dbname'],
          ['chatgpt', 'model'],
        ]) {
          const url = '**/' + plugin + '/api/config'
          let fail = true
          await formPage.route(url, (r) => {
            if (r.request().method() === 'GET')
              return r.fulfill({ json: { retcode: 0, data: { [field]: '原值' } } })
            return r.fulfill({
              json: fail
                ? { retcode: -1, message: '模拟失败' }
                : { retcode: 0, data: { message: '保存成功' } },
            })
          })
          await formPage.route(url + '/delete', (r) =>
            r.fulfill({ json: { retcode: 0, data: { message: '清空成功' } } }),
          )
          await formPage.goto('/' + plugin + '/')
          await formPage.waitForSelector('#save:enabled')
          const control = formPage.locator('#' + field)
          const original = await control.inputValue()
          assert.equal(await dirty(), false)
          await control.fill('改动')
          assert.match(await formPage.innerText('#status'), /尚未保存/)
          await formPage.waitForFunction(() => {
            const field = document.activeElement.getBoundingClientRect()
            return (
              field.top >= 0 &&
              field.bottom <= document.querySelector('.save-bar').getBoundingClientRect().top
            )
          })
          assert.equal(await dirty(), true)
          await control.fill(original)
          assert.doesNotMatch(await formPage.innerText('#status'), /尚未保存/)
          assert.equal(await dirty(), false)
          await control.fill('重新修改')
          await formPage.click('#save')
          await formPage.getByText(/保存失败/).waitFor()
          assert.equal(await dirty(), true)
          fail = false
          await formPage.click('#save')
          await formPage.waitForSelector('#save:enabled')
          assert.equal(await dirty(), false)
          await control.fill('再次修改')
          formPage.once('dialog', (d) => d.accept())
          await formPage.click('#clear')
          await formPage.waitForSelector('#save:enabled')
          assert.equal(await dirty(), false)
        }
      } finally {
        await formPage.close()
      }
    })
    await t.test('模型参数的空值和零值分别提交，测试连接前校验范围', async () => {
      const temperatures = []
      const endpoint = '**/chatgpt/api/test'
      await p.route(endpoint, (route) => {
        temperatures.push(route.request().postDataJSON().temperature)
        return route.fulfill({ json: { retcode: 0, data: { message: '测试' } } })
      })
      try {
        await p.goto('/chatgpt/')
        await p.waitForSelector('#test:enabled')
        await p.getByText('模型参数', { exact: true }).click()
        await p.fill('#temperature', '3')
        await p.getByText('模型参数', { exact: true }).click()
        await p.click('#test')
        assert(await p.isVisible('#temperature'))
        for (const value of ['0', '']) {
          await p.fill('#temperature', value)
          await p.click('#test')
          await p.waitForSelector('#test:enabled')
        }
        assert.deepEqual(temperatures, [0, 0.7])
        // 测试连接成功不能将更改视为已保存。
        assert(await p.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))))
      } finally {
        await p.unroute(endpoint)
      }
    })
    await t.test('日志按等级和关键词过滤，展开和导出保留多行和毫秒', async () => {
      const time = '2026-12-23 09:10:11.234'
      const data = ['info', 'warn', 'error', 'debug'].map((level) => ({
        time,
        level,
        target: 'test',
        message: '第一行\n第二行\n第三行\n第四行',
      }))
      await p.route('**/api/logs', (route) => route.fulfill({ json: { retcode: 0, data } }))
      await p.goto('/#logs')
      await p.waitForSelector('#logs [data-level=ERROR]')
      assert.equal(await p.locator('#logs details').count(), 4)
      await p.selectOption('#level', 'WARN')
      await p.fill('#filter', '第四行')
      assert.equal(await p.locator('#logs details').count(), 1)
      await p.click('#logs summary')
      await p.getByText('恢复刷新', { exact: true }).waitFor()
      assert.match(await p.innerText('#logs'), /09:10:11.234/)
      await p.click('[aria-label=复制与导出日志]')
      const download = p.waitForEvent('download')
      await p.getByText('导出 TXT').click()
      const text = await fs.readFile(await (await download).path(), 'utf8')
      assert.equal(text, '\uFEFF' + time + ' WARN test ' + data[1].message + '\n')
      await p.goto('/redlang/watchlog.html')
      await p.getByText('已连接', { exact: true }).waitFor()
      await p.waitForSelector('#stream [data-level=INFO]')
    })
    assert.deepEqual(errors, [])
  } finally {
    try {
      await browser?.close()
    } finally {
      if (app) {
        app.child.kill()
        await app.closed
      }
      await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 })
    }
  }
})
