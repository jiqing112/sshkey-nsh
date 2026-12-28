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
App.tsx            Tab 外壳（密钥 / 主机 / Config / 密钥库 / 备份）+ 底部操作记录
src/ui/            样式组件层：Button(variant/size)、Field、Select、Check、Card、LogView
src/lib/
  keys.ts          generateKeyPair / fingerprintOf / scanKeystore / deleteKeyPair
  remote.ts        pushPublicKey / revokePublicKey / testPasswordless / diagnose / openTerminal
  sshconfig.ts     ~/.ssh/config 无损解析与编辑（保留注释、空行、缩进、未知指令）
  backup.ts        备份的列出 / 查看 / 恢复 / 删除（~/.ssh_key_manager_backups/）
  store.ts         主机列表与密钥标记（~/.ssh_key_manager_hosts.json / _marks.json）
  importexport.ts  从 config 导入主机 / 导出 JSON / .ppk 检测
  log.ts           全局操作记录
src/pages/         五个 Tab 页
```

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

`nsh test` 覆盖 Tab 切换与推送表单渲染。远程操作类函数（`pushPublicKey` 等）以 `{ ok, reason }` 结果类型返回，便于单测注入。
