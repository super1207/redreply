# 管理台前端开发

管理台由 Rust 提供多个独立页面。框架和插件共享样式、导航和请求工具，脚本编辑器使用仓库自带的 Vue。常规构建只需 Cargo。

## 按功能找入口

| 功能 | 源码 | 修改位置 |
| --- | --- | --- |
| 公共界面 | `crates/redreply-bot/res/webui/` | `app.css` 定义主题和通用控件，`app.js` 提供 `UI` 对象、偏好和请求方法 |
| 框架管理台 | 同上 | `index.html` 定义布局，`console.js` 负责导航和概览刷新，`adapters.js` 管理连接列表与表单 |
| 日志 | 同上及 `res/watchlog.html` | 框架日志和运行日志分别获取数据，复用 `logs.js` 和 `logs.css` 做筛选、展示和导出 |
| 脚本管理 | `res/` | `library.js` 管理脚本包列表和筛选，`package.js` 管理包内编辑和本地草稿 |
| 编辑与调试 | `res/` | `editor.js` 加载 `custom_editor.vue` 并提供调试逻辑。输入、光标和高亮在组件内处理 |
| 插件配置 | `crates/plugin-*/page.html` | MQTT、PostgreSQL 和 ChatGPT（plugin-tianwang）各自维护页面，所属插件的 `src/config.rs` 嵌入页面 |

## 资源与数据

- 框架通过 `crates/redreply-bot/src/console.rs` 注册公共静态资源。新增 `/ui/` 文件时同步登记路径、媒体类型和 `tests/framework.rs` 的资源检查。公共资源中只放静态内容，权限和配置通过接口获取。
- 启动时 `crates/redreply-core/src/resource_manager.rs` 将 `res/` 和文档写入数据目录的 `webui/`。修改仓库里的源文件后重新构建并重启，直接编辑运行目录会在下次启动时被覆盖。
- 使用 `UI.request` 调用框架接口，使用 `UI.api` 调用 `/redlang/api/`。保存沿用原有的整包写入方式。页面中的草稿只存于当前标签页，不能阻止其他窗口覆盖修改。保存可能触发初始化，响应丢失时用 `UI.saveChecked` 回读核对，避免重复提交。
- 包内编辑器用 `scriptView` 和 `scriptPanel` 记录浏览器历史层级。新增弹窗时通过 `showPanel` 打开，让手机返回键先关闭弹窗，再回到列表。
- 插件配置页使用 `UI.guardConfig` 检测未保存的表单。仅在加载、保存或清空成功后调用返回的 `markSaved()` 更新基准值。测试连接不改变保存状态，配置内容不写入浏览器存储。

## 本地验证

在仓库根目录运行以下命令。浏览器测试需要 Node.js 能加载 `playwright`，并已安装 Microsoft Edge Beta。

```sh
cargo build -p redreply
cargo test -p redreply-bot --test framework
node --test crates/redreply/tests/webui.cjs
```

浏览器测试自动启动临时实例，使用独立数据目录和回环地址。修改移动端布局时，重点检查窄屏下的返回位置、键盘弹出后的末行和工具栏，以及长表单的错误定位。
