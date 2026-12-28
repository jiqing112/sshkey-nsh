# SSH 密钥管理器

Native Shell (NSH) 桌面应用：生成 SSH 密钥对、推送公钥到远程主机、管理已授权主机与 `~/.ssh/config`（含代理与高级选项、原始文本编辑），支持撤销、备份与设置。

## 界面

| 密钥 · 密码登录 | 密钥 · 私钥登录 |
|---|---|
| ![密钥](docs/screenshots/key.png) | ![密钥 · 私钥登录](docs/screenshots/key-private.png) |

| 主机 | SSH 配置 |
|---|---|
| ![主机](docs/screenshots/hosts.png) | ![SSH 配置](docs/screenshots/config.png) |

| SSH 配置 · 原始编辑 | 密钥库 |
|---|---|
| ![SSH 配置 · 原始编辑](docs/screenshots/config-raw.png) | ![密钥库](docs/screenshots/keystore.png) |

| 备份 | 设置 |
|---|---|
| ![备份](docs/screenshots/backup.png) | ![设置](docs/screenshots/settings.png) |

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

## 发布

推送 `v*` 标签（或在 Actions 页手动触发 Release 工作流）即自动校验、打包并发布 GitHub Release：

```sh
git tag v1.0.0 && git push origin v1.0.0
```

| 任务 | 运行环境 | 产物 |
|---|---|---|
| Check, build & test | windows-latest | `nsh check` / `nsh build` / `nsh test` |
| Package (windows) | windows-latest | `ssh-key-manager-windows-x64.zip`，装有 Inno Setup 时附 `-setup.exe` |
| Package (macos) | macos-latest | `ssh-key-manager-macos-<arch>.zip`（ad hoc 签名） |
| Package (linux) | ubuntu-24.04 | `ssh-key-manager-linux-<arch>.tar.gz` |
| Publish GitHub Release | ubuntu-latest | 汇总以上产物并创建 Release |

当前发布：<https://github.com/jiqing112/sshkey-nsh/releases/latest>

前置条件：本机装有 OpenSSH 客户端（`ssh`、`ssh-keygen` 在 PATH 中）。

## 权限（nsh.json capabilities）

| 能力 | 用途 |
|---|---|
| `homeDir` | 定位 `~/.ssh` 与设置、主机记录等文件 |
| `fs.read/write` | 读写密钥、config、主机记录、设置、备份（限 `${homeDir}` 与应用数据目录） |
| `process.execute` | 仅 `ssh`、`ssh-keygen`、`chmod`、各平台终端程序与目录打开程序（`explorer.exe` / `open` / `xdg-open`） |
| `process.env` | 仅 `SSH_ASKPASS` / `SSH_ASKPASS_REQUIRE` / `DISPLAY`（密码推送的 askpass 注入） |
| `clipboard` | 复制公钥 |
| `windows` | 主窗口 |
| `application` | 托盘图标、窗口显示 / 隐藏、关闭行为与退出控制 |

密码不会落盘：推送时写一个临时 askpass 脚本（Unix 下 `chmod 700`），用完即删。Windows 下密码含引号/换行不支持密码推送，请用已有私钥认证。

## 结构

```
App.tsx            应用外壳：左侧导航（Tabs/Tab：密钥 / 主机 / 配置 / 密钥库 / 备份 / 设置）+ 内容区 + 底部操作记录
                   应用设置：主题 setColorScheme、托盘 Tray、关闭窗口最小化到托盘
DESIGN.md          设计规范：Design Token、间距语义、组件语义表、Do / Don't
src/ui/
  tokens.ts        Design Token：RADIUS / SPACE / TEXT / CONTROL
  Button.tsx       variant(primary|secondary|destructive|danger|ghost) / size(sm|md) / stretch / busy
  Field.tsx        标签 + 输入 + 内联错误（无帮助文案）
  Select.tsx       下拉选择（选项 > 4 时使用）
  Segmented.tsx    分段控件（2–4 个互斥选项）
  Switch.tsx       整行开关（标签 + 右侧 Switch）
  Check.tsx        复选框，支持 indeterminate
  Card.tsx         标题 + 右侧操作 + 内容，连续圆角
  Badge.tsx        状态徽标（neutral|primary|warning|destructive）
  PageHeader.tsx   页面标题 + 右侧动作
  EmptyState.tsx   空状态（一句事实 + 一个动作）
  InfoRow.tsx      键值对行
  LogView.tsx      操作记录（分级着色 + 清空）
src/lib/
  keys.ts          generateKeyPair（ed25519 / rsa / ecdsa + 长度 + 备注）/ inspectPublicKey / scanKeystore / deleteKeyPair
  remote.ts        pushPublicKey / revokePublicKey / testPasswordless / diagnose / openTerminal
  sshconfig.ts     ~/.ssh/config 无损解析与编辑（保留注释、空行、缩进、未知指令）；代理与高级字段；原始文本保存
  backup.ts        备份的列出 / 查看 / 恢复 / 删除（~/.ssh_key_manager_backups/）与 config 备份保留上限清理
  settings.ts      应用设置（主题 / 自动备份 / 保留数量 / 最小化到托盘），即改即存
  system.ts        版本号、用系统文件管理器打开目录
  store.ts         主机列表与密钥标记（~/.ssh_key_manager_hosts.json / _marks.json）
  importexport.ts  从 config 导入主机 / 导出 JSON / .ppk 检测
  log.ts           全局操作记录
  nav.ts           当前页面（侧栏与跨页跳转共享）
src/pages/         六个页面：密钥 / 主机 / 配置 / 密钥库 / 备份 / 设置
src/assets/icons/  侧栏与下拉用的线性图标（SVG，tint 跟随主题）
```

## 页面结构

| 页面 | 定位 | 布局与元素 |
|---|---|---|
| 密钥 | 生成密钥并推送到主机 | 「生成密钥对」：算法分段选择（Ed25519 / RSA / ECDSA，RSA 与 ECDSA 出现「长度」分段选择）+ 文件名 / 口令 / 备注；「当前密钥」（指纹、备注、私钥路径、公钥、复制/删除）；「推送公钥」：主机地址 / 端口 / 用户名 + 登录方式（密码 / 私钥 分段控件，下方只显示对应凭据字段）→ 推送公钥 / 测试免密 / 诊断 + 诊断结果 |
| 主机 | 管理已授权主机 | 左列：搜索框（按 id / 地址 / 用户 / 私钥 / 指纹过滤，全选与批量操作作用于当前筛选结果）+ 批量条（全选含半选态、推送公钥、测试免密、重新生成并替换）+ 主机列表；右列「主机详情」：连接、测试免密、推送公钥、复制公钥、撤销公钥（内联展开：指纹 + 认证方式）、移除记录 |
| 配置 | 编辑 ~/.ssh/config | 搜索框 + Host 条目：`Host <别名>` + 地址 / 用户 / 端口 / 私钥 / 代理 / 转发 徽标；编辑在条目内展开（基础字段 + 代理：无 / 跳板机 / SOCKS5 / 自定义 ProxyCommand + 高级：主机密钥校验 / 代理转发 / 心跳间隔 / 本地·远程·动态转发）；「原始编辑」直接编辑全文（行号、折叠、语法着色），支持还原与保存，保存前自动备份并按保留上限清理旧备份；「新增主机」表单默认收起 |
| 密钥库 | 本机 ~/.ssh 私钥一览 | 筛选框 + 对齐表头（文件名 / 指纹、算法、修改时间、状态、操作）；算法显示类型与位宽（如 RSA 4096）；指纹行附带备注，私钥加密时显示「已加密」徽标；状态徽标 当前 / 使用中 / 已废弃；复制公钥、废弃 / 恢复 |
| 备份 | 查看与恢复备份 | 按类型徽标（SSH 配置 / 远程授权 / 其他）分行的列表，展开查看内容，恢复或删除 |
| 设置 | 应用偏好与路径 | 外观（主题：跟随系统 / 浅色 / 深色，即改即生效）；备份（保存 config 前自动备份开关、保留数量上限 5 / 10 / 20 / 50 / 不限制）；窗口（关闭窗口时最小化到托盘）；位置（SSH 配置、密钥目录、备份目录、设置文件、版本，打开 SSH 目录 / 打开备份目录） |

## 设计要点

详见 [DESIGN.md](./DESIGN.md)：Design Token（`src/ui/tokens.ts`）、4 的倍数间距体系、连续圆角、组件语义表与 Do / Don't。

## 已知限制（纯 TSX 层做不到的事）

- **系统钥匙串存 passphrase**：TSX 无此 API。需要时写一个 nshm（Rust 扩展）调用 `keyring` crate，注册为 `#[native_module("keymgr-native")]`，TSX 侧 `import { save, load } from "keymgr-native"`；或改用「主密码加密的本地文件」方案（Web Crypto 可直接实现）。当前版本不做口令存储。
- **私钥权限**：`fs/promises` 无 `chmod`；ssh-keygen 自身生成 600，其余平台的权限由系统 ACL 管理。诊断页在 Unix 上用 `stat` 校验，Windows 上明确标注"由 ACL 控制"。
- **交互式 SSH 会话**：子进程无 TTY，「连接」通过系统终端程序（`cmd.exe start` / AppleScript / 常见终端模拟器）开窗。
- **多语言**：界面仅中文，未接入 `nsh/i18n`。
- **DSA 密钥**：OpenSSH 已弃用 DSA，不提供生成入口（仍可识别已有 DSA 密钥）。

## 测试

`nsh test` 覆盖侧栏六页切换、推送表单登录方式切换（密码 ↔ 私钥）、主机校验提示、SSH 配置新增表单默认收起与展开、代理选项切换与 SOCKS5 命令预览、原始编辑与表单视图切换、设置页选项展示。远程操作类函数（`pushPublicKey` 等）以 `{ ok, reason }` 结果类型返回，便于单测注入。
