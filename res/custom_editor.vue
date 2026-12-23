<template>
  <div class="editor-container" @keydown="findKey">
    <div class="custom-editor-wrapper">
      <pre ref="highlightLayer" class="editor-layer highlight-layer" aria-hidden="true"></pre>
      <textarea
        ref="inputLayer"
        aria-label="脚本内容"
        :readonly="readonly"
        class="editor-layer input-layer"
        spellcheck="false"
        autocapitalize="off"
        autocorrect="off"
        autocomplete="off"
        placeholder="请输入脚本内容..."
        @input="handleInput"
        @scroll="syncScroll"
        @keydown="handleKeyDown"
        @click="render"
        @keyup="render"
        @focus="render"
      ></textarea>
    </div>
    <section v-if="finding" class="find-bar" aria-label="查找替换">
      <div>
        <input
          ref="needle"
          v-model="needle"
          aria-label="查找文本"
          placeholder="查找文本"
          autocomplete="off"
          @input="locate(0)"
        />
        <button type="button" aria-label="上一个匹配" :disabled="!hits.length" @click="step(-1)">↑</button>
        <button type="button" aria-label="下一个匹配" :disabled="!hits.length" @click="step(1)">↓</button>
        <button type="button" aria-label="关闭查找" @click="closeFind">×</button>
      </div>
      <div v-if="!readonly">
        <input v-model="replacement" aria-label="替换文本" placeholder="替换为（可留空）" />
        <button type="button" :disabled="!hits.length" @click="replaceText(false)">替换</button>
        <button type="button" :disabled="!hits.length" @click="replaceText(true)">全部替换</button>
      </div>
      <small role="status">
        {{ needle ? (hits.length ? hit + 1 + ' / ' + hits.length : '未找到匹配') : '按原文查找，区分大小写' }}
      </small>
    </section>
    <button v-else-if="readonly" type="button" data-icon="search" @click="openFind">查找</button>
    <div v-else class="shortcuts" @mousedown.prevent>
      <button type="button" @click="insert('【】')">【】</button>
      <button type="button" @click="insert('@')">@</button>
      <button type="button" data-icon="undo" @click="history('undo')">撤销</button>
      <button type="button" data-icon="redo" @click="history('redo')">重做</button>
      <button type="button" data-icon="search" @click="openFind">查找</button>
      <button type="button" data-icon="code" @click="openCommands">命令</button>
    </div>
    <dialog v-if="!readonly" ref="commands">
      <div class="line">
        <h2>插入命令</h2>
        <button type="button" class="dismiss" aria-label="关闭" @click="$refs.commands.close()"></button>
      </div>
      <input type="search" autofocus v-model="keyword" placeholder="查找命令" aria-label="查找命令" />
      <div class="actions">
        <button
          type="button"
          v-for="cmd in matches"
          :key="cmd"
          @click="
            $refs.commands.close();
            insert('【' + cmd + '】');
          "
        >
          {{ cmd }}
        </button>
      </div>
      <p class="hint">
        {{ matches.length ? '点击插入，带参数的命令请补充参数。' : '没有匹配的命令。' }}
        <a href="/docs/index.html#/detailref/" target="_blank" rel="noopener">查看语法参考 ↗</a>
      </p>
    </dialog>
  </div>
</template>

<script>
export default {
  name: 'CustomEditor',
  props: { modelValue: String, readonly: Boolean },
  emits: ['update:modelValue', 'input-change'],
  data() {
    return {
      finding: false,
      needle: '',
      replacement: '',
      hits: [],
      hit: 0,
      keyword: '',
      commands: [
        '发送者昵称',
        '发送者ID',
        '群ID',
        '机器人ID',
        '机器人平台',
        '空格',
        '换行',
        '图片',
        '打印日志',
      ],
      MAX_COLORS: 4,
    };
  },
  computed: {
    matches() {
      return this.commands.filter((s) => s.includes(this.keyword.trim())).slice(0, 24);
    },
  },
  watch: {
    modelValue(v) {
      if (this.getText() !== v) this.setText(v);
    },
  },
  mounted() {
    this.setText(this.modelValue);
    this.resizeObserver = new ResizeObserver(() => {
      if (this.finding) this.markHit();
      else {
        const el = this.$refs.inputLayer;
        this.syncScroll();
        if (el === document.activeElement) {
          const caret = el.selectionDirection === 'backward' ? el.selectionStart : el.selectionEnd;
          this.reveal(caret, caret);
        }
      }
    });
    this.resizeObserver.observe(this.$refs.inputLayer);
    this.viewport = window.visualViewport || window;
    this.viewport.addEventListener('resize', this.fitViewport);
  },
  beforeUnmount() {
    CSS.highlights?.delete('script-pair');
    this.viewport.removeEventListener('resize', this.fitViewport);
    cancelAnimationFrame(this.viewportFrame);
    this.resizeObserver.disconnect();
    CSS.highlights?.delete('script-match');
  },
  methods: {
    // 软键盘可能只改变可视视口，编辑器本身的高度不一定随之变化。
    fitViewport() {
      cancelAnimationFrame(this.viewportFrame);
      this.viewportFrame = requestAnimationFrame(() => {
        const view = window.visualViewport;
        if (view && view.scale !== 1) return;
        const room = view?.height ?? window.innerHeight;
        const editor = this.$el;
        editor.style.setProperty('--editor-room', room + 'px');
        const active = document.activeElement;
        if (!editor.contains(active) || !active.matches('textarea, .find-bar input')) return;
        const rect = editor.getBoundingClientRect();
        const top = view?.offsetTop || 0;
        if (rect.top < top || rect.bottom > top + room) {
          const target = rect.height > room ? active : editor;
          target.scrollIntoView({ block: 'nearest' });
        }
      });
    },
    findKey(e) {
      if (e.isComposing) return;
      if (this.finding && e.key === 'Enter' && e.target.tagName === 'INPUT') {
        e.preventDefault();
        if (e.target === this.$refs.needle) this.step(e.shiftKey ? -1 : 1);
        else this.replaceText(false);
      } else if (this.finding && e.key === 'Escape') {
        e.preventDefault();
        this.closeFind();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        this.openFind();
      }
    },
    async openFind(term) {
      const el = this.$refs.inputLayer;
      CSS.highlights?.delete('script-pair');
      const selection = el.value.slice(el.selectionStart, el.selectionEnd);
      if (typeof term === 'string') this.needle = term;
      else if (selection && !selection.includes('\n')) this.needle = selection;
      this.finding = true;
      await this.$nextTick();
      if (typeof term !== 'string') {
        this.$refs.needle.focus();
        this.$refs.needle.select();
      }
      this.locate(typeof term === 'string' ? 0 : el.selectionStart);
    },
    closeFind() {
      this.finding = false;
      CSS.highlights?.delete('script-match');
      this.renderedCursor = null;
      this.$refs.inputLayer.focus({ preventScroll: true });
      this.render();
    },
    locate(from) {
      const hits = [];
      const text = this.getText();
      if (this.needle) {
        let offset = text.indexOf(this.needle);
        while (offset >= 0) {
          hits.push(offset);
          offset = text.indexOf(this.needle, offset + this.needle.length);
        }
      }
      this.hits = hits;
      this.hit = Math.max(
        0,
        hits.findIndex((i) => i >= from),
      );
      this.markHit();
    },
    step(delta) {
      if (!this.hits.length) return;
      this.hit = (this.hit + delta + this.hits.length) % this.hits.length;
      this.markHit();
    },
    // 在已有高亮层上标记当前匹配，不重写整段 HTML。文本可能跨多个语法节点。
    markHit() {
      CSS.highlights?.delete('script-match');
      if (!this.hits.length) return;
      const start = this.hits[this.hit];
      const end = start + this.needle.length;
      this.$refs.inputLayer.setSelectionRange(start, end);
      this.reveal(start, end, true);
    },
    jumpTo({ start, end }) {
      if (this.finding) this.closeFind();
      const el = this.$refs.inputLayer;
      el.focus({ preventScroll: true });
      el.setSelectionRange(start, end);
      this.render();
      this.reveal(start, end);
      el.scrollIntoView({ block: 'nearest' });
    },
    reveal(start, end, highlight = false) {
      const el = this.$refs.inputLayer;
      const layer = this.$refs.highlightLayer;
      if (start === el.value.length) {
        el.scrollTop = el.scrollHeight;
        this.syncScroll();
        return;
      }
      const range = this.textRange(start, end);
      if (!range) return;
      if (highlight && CSS.highlights) CSS.highlights.set('script-match', new Highlight(range));
      const rect = range.getBoundingClientRect();
      const top = rect.top - layer.getBoundingClientRect().top;
      if (start !== end || top < 0 || top + rect.height > el.clientHeight)
        el.scrollTop += top - el.clientHeight / 3;
      this.syncScroll();
    },
    // 语法层变动后按需建立偏移表，移动光标和查找下一个匹配时共用。
    textRange(start, end) {
      if (!this.textNodes) {
        const tree = document.createTreeWalker(this.$refs.highlightLayer, NodeFilter.SHOW_TEXT);
        this.textNodes = [];
        let offset = 0;
        while (tree.nextNode()) {
          const node = tree.currentNode;
          this.textNodes.push({ node, offset });
          offset += node.length;
        }
      }
      const locate = (pos) => {
        let left = 0,
          right = this.textNodes.length;
        while (left < right) {
          const mid = (left + right) >>> 1;
          if (this.textNodes[mid].offset <= pos) left = mid + 1;
          else right = mid;
        }
        return this.textNodes[left - 1];
      };
      const first = locate(start),
        last = locate(Math.max(start, end - 1));
      if (!first || !last || end > last.offset + last.node.length) return null;
      const range = document.createRange();
      range.setStart(first.node, start - first.offset);
      range.setEnd(last.node, end - last.offset);
      return range;
    },
    replaceText(all) {
      if (this.readonly || !this.hits.length) return;
      if (all && !confirm('确认替换当前脚本中的 ' + this.hits.length + ' 处匹配？')) return;
      const el = this.$refs.inputLayer;
      const start = all ? 0 : this.hits[this.hit];
      const end = all ? el.value.length : start + this.needle.length;
      const value = all ? el.value.split(this.needle).join(this.replacement) : this.replacement;
      el.focus({ preventScroll: true });
      el.setSelectionRange(start, end);
      this.replacing = true;
      try {
        // 使用原生编辑操作，让一次全部替换可用一次撤销恢复。
        if (!document.execCommand(value ? 'insertText' : 'delete', false, value)) {
          el.setRangeText(value, start, end, 'end');
        }
        this.handleInput();
      } finally {
        this.replacing = false;
      }
      this.locate(start + value.length);
    },
    async openCommands() {
      this.keyword = '';
      this.$refs.commands.showModal();
      if (this.commands.length > 9) return;
      try {
        const res = await fetch('/docs/detailref/README.md');
        if (!res.ok) return;
        const names = [...(await res.text()).matchAll(/^###\s+([^\s(（<]+)\s*$/gm)].map((m) => m[1]);
        this.commands = [...new Set([...this.commands, ...names])];
      } catch {
        /* 离线时保留常用命令 */
      }
    },
    insert(value) {
      const el = this.$refs.inputLayer;
      if (this.readonly) return;
      el.focus();
      const start = el.selectionStart;
      const pair = value === '【】';
      if (pair) value = '【' + el.value.slice(start, el.selectionEnd) + '】';
      if (!document.execCommand('insertText', false, value)) {
        el.setRangeText(value, start, el.selectionEnd, 'end');
      }
      if (pair) el.setSelectionRange(start + 1, start + value.length - 1);
      this.handleInput();
    },
    history(action) {
      this.$refs.inputLayer.focus();
      document.execCommand(action);
    },
    getText() {
      return this.$refs.inputLayer.value;
    },
    setText(val) {
      if (this.finding) this.closeFind();
      this.$refs.inputLayer.value = val || '';
      this.$nextTick(() => {
        this.render();
        this.syncScroll();
      });
    },
    escapeHtml(str) {
      return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    },
    // 只定位有明确对应关系的错误。重复命令或动态脚本中的错误不猜测行号。
    errorLocation(text, error) {
      const name = /^命令`([^`]+)`执行失败/.exec(error)?.[1];
      const { unclosed, commands } = this.analyzeMatches(text, name);
      let start;
      if (/^未闭合的(原始字符串|命令名|命令参数|开始括号)/.test(error)) start = unclosed;
      else if (error === '期望 1 个字符，但输入结束' && text.endsWith('【')) start = unclosed;
      else if (/^期望转义字符/.test(error)) start = text.length - 1;
      else if (name && commands.length === 1) start = commands[0];
      if (start === undefined || start < 0) return null;
      return { start, end: start + 1 + (name?.length || 0), line: text.slice(0, start).split('\n').length };
    },
    analyzeMatches(text, name) {
      const commands = [];
      const pairs = {};
      const stack = [];
      let i = 0;

      while (i < text.length) {
        // 1. 优先检测注释
        if (text.startsWith('##', i)) {
          const lineEnd = text.indexOf('\n', i);
          i = lineEnd === -1 ? text.length : lineEnd;
          continue;
        }

        // 2. 检测原始字符串 【@
        if (text.startsWith('【@', i)) {
          stack.push({ index: i, type: 'raw' });
          i += 2; // 跳过 【@

          let innerDepth = 0;
          // 进入原始字符串内部循环
          while (i < text.length) {
            if (text[i] === '\\' && ['#', '\\'].includes(text[i + 1])) {
              i += 2;
              continue;
            }
            if (text.startsWith('##', i)) {
              const end = text.indexOf('\n', i);
              i = end < 0 ? text.length : end;
              continue;
            }

            const char = text[i];
            if (char === '【') {
              innerDepth++;
              i++;
            } else if (char === '】') {
              if (innerDepth > 0) {
                innerDepth--;
                i++;
              } else {
                // 找到结束符
                const startInfo = stack.pop();
                if (startInfo) {
                  pairs[startInfo.index] = i;
                  pairs[i] = startInfo.index;
                }
                i++; // 消费这个 】
                break; // 退出内部循环
              }
            } else {
              i++;
            }
          }
          continue;
        }

        // 3. 普通模式下的转义
        if (text[i] === '\\') {
          i += 2;
          continue;
        }

        // 4. 普通左括号
        if (text[i] === '【') {
          if (name && text.startsWith(name, i + 1) && /[【】@]/.test(text[i + 1 + name.length]))
            commands.push(i);
          stack.push({ index: i, type: 'normal' });
          i++;
          continue;
        }

        // 5. 普通右括号
        if (text[i] === '】') {
          if (stack.length > 0 && stack[stack.length - 1].type === 'normal') {
            const startInfo = stack.pop();
            pairs[startInfo.index] = i;
            pairs[i] = startInfo.index;
          }
          i++;
          continue;
        }

        i++;
      }

      return { pairs, commands, unclosed: stack.at(-1)?.index };
    },
    highlightPair(indices) {
      CSS.highlights.delete('script-pair');
      if (!indices.length || this.finding) return;
      const ranges = indices.map((i) => this.textRange(i, i + 1));
      if (ranges.every(Boolean)) CSS.highlights.set('script-pair', new Highlight(...ranges));
    },
    render() {
      const inputEl = this.$refs.inputLayer;
      const highlightEl = this.$refs.highlightLayer;
      if (!inputEl || !highlightEl) return;

      const text = inputEl.value;
      const cursorIndex = inputEl.selectionStart;
      // 点击、输入和 keyup 可能重复请求同一帧的高亮。
      const edited = this.renderedText !== text;
      if (!edited && this.renderedCursor === cursorIndex) return;
      if (edited) this.syntax = this.analyzeMatches(text);
      const { pairs, unclosed } = this.syntax;
      const pos = pairs[cursorIndex] !== undefined ? cursorIndex : cursorIndex - 1;
      const pair = pairs[pos] === undefined ? [] : [pos, pairs[pos]];
      this.renderedText = text;
      this.renderedCursor = cursorIndex;
      if (!edited && CSS.highlights) return this.highlightPair(pair);
      // 不支持 CSS 自定义高亮的浏览器继续使用行内标记。
      const activeIndices = new Set(CSS.highlights ? [] : pair);

      let html = '';
      let depth = 1;
      let i = 0;

      const getColorClass = (d) => {
        if (d <= 0) return 'lvl-1';
        const colorIdx = ((d - 1) % this.MAX_COLORS) + 1;
        return `lvl-${colorIdx}`;
      };
      const openSpan = (d) => `<span class="${getColorClass(d)}">`;
      const closeSpan = () => `</span>`;

      html += openSpan(depth);

      while (i < text.length) {
        // 1. 注释渲染 (优先级最高)
        if (text.startsWith('##', i)) {
          let lineEnd = text.indexOf('\n', i);
          if (lineEnd === -1) lineEnd = text.length;
          const comment = text.substring(i, lineEnd);
          html += `<span class="comment-text">${this.escapeHtml(comment)}</span>`;
          i = lineEnd;
          continue;
        }

        // 2. 原始字符串渲染 【@
        if (text.startsWith('【@', i)) {
          const isActive = activeIndices.has(i);

          html += closeSpan();
          depth++;
          html += openSpan(depth);

          // 渲染 【 (带高亮类)
          html +=
            unclosed === i
              ? '<span class="error-bracket">【</span>'
              : isActive
                ? '<span class="active-pair">【</span>'
                : '【';
          // 渲染 @
          html += '@';

          i += 2; // 跳过 【@

          let innerDepth = 0;
          while (i < text.length) {
            if (text[i] === '\\' && ['#', '\\'].includes(text[i + 1])) {
              html += this.escapeHtml(text.slice(i, i + 2));
              i += 2;
              continue;
            }
            if (text.startsWith('##', i)) {
              const end = text.indexOf('\n', i);
              const stop = end < 0 ? text.length : end;
              html += '<span class="comment-text">' + this.escapeHtml(text.slice(i, stop)) + '</span>';
              i = stop;
              continue;
            }

            const char = text[i];
            if (char === '【') {
              innerDepth++;
              html += this.escapeHtml(char);
              i++;
            } else if (char === '】') {
              if (innerDepth > 0) {
                innerDepth--;
                html += this.escapeHtml(char);
                i++;
              } else {
                // 找到结束符
                const isEndActive = activeIndices.has(i);

                html += isEndActive ? '<span class="active-pair">】</span>' : '】';

                // 恢复层级
                html += closeSpan();
                depth--;
                html += openSpan(depth);

                i++; // 消费这个 】
                break; // 退出内部循环
              }
            } else {
              html += this.escapeHtml(char);
              i++;
            }
          }
          continue;
        }

        // 3. 普通转义
        if (text[i] === '\\') {
          if (i + 1 < text.length) {
            html += this.escapeHtml(text.substring(i, i + 2));
            i += 2;
          } else {
            html += this.escapeHtml('\\');
            i++;
          }
          continue;
        }

        // 4. 普通左括号
        if (text[i] === '【') {
          const isActive = activeIndices.has(i);
          html += closeSpan();
          depth++;
          html += openSpan(depth);
          html +=
            unclosed === i
              ? '<span class="error-bracket">【</span>'
              : isActive
                ? '<span class="active-pair">【</span>'
                : '【';
          i++;
          continue;
        }

        // 5. 普通右括号
        if (text[i] === '】') {
          const isActive = activeIndices.has(i);
          const activeClass = isActive ? ' active-pair' : '';
          if (depth > 1) {
            html += isActive ? '<span class="active-pair">】</span>' : '】';
            html += closeSpan();
            depth--;
            html += openSpan(depth);
          } else {
            html += `<span class="error-bracket${activeClass}">】</span>`;
          }
          i++;
          continue;
        }

        // 6. 其他字符
        html += this.escapeHtml(text[i]);
        i++;
      }

      html += closeSpan();
      if (text.endsWith('\n')) {
        html += '<br>&nbsp;';
      }
      highlightEl.innerHTML = html.replace(/<span class="lvl-[1-4]"><\/span>/g, '');
      this.textNodes = null;
      if (CSS.highlights) this.highlightPair(pair);
    },
    syncScroll() {
      if (this.$refs.inputLayer && this.$refs.highlightLayer) {
        this.$refs.highlightLayer.scrollTop = this.$refs.inputLayer.scrollTop;
        this.$refs.highlightLayer.scrollLeft = this.$refs.inputLayer.scrollLeft;
      }
    },
    handleInput() {
      if (this.finding && !this.replacing) this.closeFind();
      this.render();
      this.syncScroll();
      this.$emit('update:modelValue', this.getText());
      this.$emit('input-change', this.$refs.inputLayer.value);
    },
    handleKeyDown(e) {
      if (this.readonly || e.isComposing) return;
      const inputEl = this.$refs.inputLayer;
      if (e.ctrlKey && e.key === '/') {
        e.preventDefault();
        const start = inputEl.selectionStart;
        const end = inputEl.selectionEnd;
        const value = inputEl.value;
        let startLineIndex = value.lastIndexOf('\n', start - 1) + 1;
        let endLineIndex = value.indexOf('\n', end);
        if (endLineIndex === -1) endLineIndex = value.length;
        const blockStart = startLineIndex;
        const blockEnd = endLineIndex;
        const selectedText = value.substring(blockStart, blockEnd);
        const lines = selectedText.split('\n');
        const validLines = lines.filter((line) => line.trim().length > 0);
        const allCommented = validLines.length > 0 && validLines.every((line) => /^\s*##/.test(line));
        let newLines;
        if (allCommented) {
          newLines = lines.map((line) => line.replace(/^(\s*)## ?/, '$1'));
        } else {
          newLines = lines.map((line) => {
            if (line.trim().length === 0) return line;
            return '## ' + line;
          });
        }
        const newText = newLines.join('\n');
        inputEl.setRangeText(newText, blockStart, blockEnd, 'select');
        this.handleInput();
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = inputEl.selectionStart;
        const end = inputEl.selectionEnd;
        const value = inputEl.value;
        const hasSelection = start !== end;
        let startLineIndex = value.lastIndexOf('\n', start - 1) + 1;
        let endLineIndex = value.indexOf('\n', end);
        if (endLineIndex === -1) endLineIndex = value.length;
        const blockStart = startLineIndex;
        const blockEnd = endLineIndex;
        const selectedText = value.substring(blockStart, blockEnd);
        const lines = selectedText.split('\n');
        let newText = '';
        if (e.shiftKey) {
          const modifiedLines = lines.map((line) => {
            let removeCount = 0;
            if (line.startsWith('    ')) removeCount = 4;
            else if (line.startsWith('   ')) removeCount = 3;
            else if (line.startsWith('  ')) removeCount = 2;
            else if (line.startsWith(' ')) removeCount = 1;
            return line.substring(removeCount);
          });
          newText = modifiedLines.join('\n');
          inputEl.setRangeText(newText, blockStart, blockEnd, 'select');
        } else {
          if (!hasSelection) {
            document.execCommand('insertText', false, '    ');
          } else {
            const modifiedLines = lines.map((line) => '    ' + line);
            newText = modifiedLines.join('\n');
            inputEl.setRangeText(newText, blockStart, blockEnd, 'select');
          }
        }
        this.handleInput();
      }
    },
  },
};
</script>
