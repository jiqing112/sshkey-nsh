# SSH 密钥管理器

Native Shell (NSH) 桌面应用：生成 SSH 密钥对、推送公钥到远程主机、管理已授权主机与 `~/.ssh/config`，支持撤销与备份。

## 原理

**公钥传远程，私钥留本地。** 登录靠的是数学配对：`ssh-keygen` 生成一对密钥，公钥追加到远程的 `~/.ssh/authorized_keys`，私钥永远只存在本机。远程 sshd 用公钥发起一道只有持私钥者才能通过的挑战，全程不传输任何口令。撤销 = 从 `authorized_keys` 删掉对应一行；备份 = 改动前把这一行归档。

## 安装与运行

```sh
# 1. 安装 nsh CLI（Windows PowerShell）
irm https://nsh.dev/install.ps1 | iex
# macOS/Linux: curl -fsSL https://nsh.dev/install.sh | sh

# 2. 运行（开发模式，热更新）
nsh run --target windows        # 或 macos / linux

# 3. 验证
nsh check                       # 类型检查（唯一权威）
nsh build                       # bundler 检查（裸文本、未知 class、capabilities 拼写）
nsh test                        # 无头测试

# 4. 打包
nsh package --target windows -o dist
```

前置条件：本机装有 OpenSSH 客户端（`ssh`、`ssh-keygen` 在 PATH 中）。

## 权限（nsh.json capabilities）

| 能力 | 用途 |
|---|---|
| `homeDir` | 定位 `~/.ssh` |
| `fs.read/write` | 读写密钥、config、主机记录、备份（限 `${homeDir}` 与应用数据目录） |
| `process.execute` | 仅 `ssh`、`ssh-keygen`、`chmod` 及各平台终端程序 |
| `process.env` | 仅 `SSH_ASKPASS` / `SSH_ASKPASS_REQUIRE` / `DISPLAY`（密码推送的 askpass 注入） |
| `clipboard` | 复制公钥 |
| `windows` | 主窗口 |

密码不会落盘：推送时写一个临时 askpass 脚本（Unix 下 `chmod 700`），用完即删。Windows 下密码含引号/换行不支持密码推送，请用已有私钥认证。

## 结构

```
App.tsx            应用外壳：左侧导航（密钥与推送 / 主机 / SSH 配置 / 密钥库 / 备份）+ 内容区 + 底部操作记录
src/ui/            样式组件层：Button(variant/size/stretch)、Field、Select(help)、Check、Card(title/subtitle/headerRight)、
                   Badge、PageHeader、EmptyState、InfoRow、Segmented（分段选择）、LogView（分级着色 + 清空）
src/lib/
  keys.ts          generateKeyPair / fingerprintOf / scanKeystore / deleteKeyPair
  remote.ts        pushPublicKey / revokePublicKey / testPasswordless / diagnose / openTerminal
  sshconfig.ts     ~/.ssh/config 无损解析与编辑（保留注释、空行、缩进、未知指令）
  backup.ts        备份的列出 / 查看 / 恢复 / 删除（~/.ssh_key_manager_backups/）
  store.ts         主机列表与密钥标记（~/.ssh_key_manager_hosts.json / _marks.json）
  importexport.ts  从 config 导入主机 / 导出 JSON / .ppk 检测
  log.ts           全局操作记录
  nav.ts           当前页面（侧栏与跨页跳转共享）
src/pages/         五个页面：密钥与推送 / 主机 / SSH 配置 / 密钥库 / 备份
src/assets/icons/  侧栏与下拉用的线性图标（SVG，tint 跟随主题）
```

## 页面结构

| 页面 | 布局与元素 |
|---|---|
| 密钥与推送 | 步骤 1「生成密钥对」（算法分段选择、文件名、可选口令）+「当前密钥」状态卡；步骤 2「推送公钥到主机」：目标主机（地址/端口/用户名，带字段级校验）→ 登录方式（密码登录 / 私钥登录 选项卡，下方凭据区高度固定：远程密码 或 从 `~/.ssh` 扫描出的登录私钥下拉）→ 推送 / 测试免密 / 连接诊断 + 诊断结果列表 |
| 主机 | 左列：批量操作条（全选、已选计数、推送当前公钥、测试免密、重新生成并替换）+ 主机列表；右列「主机详情」：连接、测试、推送、复制公钥、撤销公钥（展开为内联表单：指纹 + 登录认证）、移除 |
| SSH 配置 | Host 条目卡：别名 + 中文标签字段块（地址/用户/端口/私钥），编辑在条目内展开；「新增主机」表单默认收起，字段标注中文名与关键字 |
| 密钥库 | 筛选 + 统计，表头对齐的私钥列表（文件名/指纹、算法、修改时间、状态徽标、复制公钥 / 标记废弃） |
| 备份 | 按类型徽标（SSH 配置 / 远程授权）分行的备份列表，可展开查看内容、恢复或删除 |

## 设计要点（DESIGN）

- **Token 化**：全部颜色经语义 Token（`bg-primary`、`text-muted-foreground`、`text-warning`…），`warning` 角色在 `nsh.json` 主题中定义；页面无裸色值。
- **间距体系**：4 的倍数（卡片内缩 16、组间 12、行间 8/4）；大表面用连续圆角（`borderCurve: "continuous"`）。
- **组件语义**：确认破坏操作一律 `AlertDialog`（红色动词按钮）；工具栏破坏入口用 `danger` 幽灵变体降噪；表单用 `Field`（标签即无障碍名）；行多选用 `Checkbox`。
- **文案**：核心标签与键值对，无标语与营销文案；说明按需出现在帮助行与确认框。
- **动作清单**：Tab 指示条原生滑动；按钮 hover 色变 + 按压透明度；Dialog 淡入。

## 已知限制（纯 TSX 层做不到的事）

- **系统钥匙串存 passphrase**：TSX 无此 API。需要时写一个 nshm（Rust 扩展）调用 `keyring` crate，注册为 `#[native_module("keymgr-native")]`，TSX 侧 `import { save, load } from "keymgr-native"`；或改用「主密码加密的本地文件」方案（Web Crypto 可直接实现）。当前版本不做口令存储。
- **私钥权限**：`fs/promises` 无 `chmod`；ssh-keygen 自身生成 600，其余平台的权限由系统 ACL 管理。诊断页在 Unix 上用 `stat` 校验，Windows 上明确标注"由 ACL 控制"。
- **交互式 SSH 会话**：子进程无 TTY，「连接」通过系统终端程序（`cmd.exe start` / AppleScript / 常见终端模拟器）开窗。

## 测试

`nsh test` 覆盖侧栏五页切换、推送表单登录方式切换（密码 ↔ 私钥）、主机校验提示、SSH 配置新增表单展开。远程操作类函数（`pushPublicKey` 等）以 `{ ok, reason }` 结果类型返回，便于单测注入。
