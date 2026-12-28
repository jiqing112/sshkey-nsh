# 设计规范（DESIGN）

单一目的、单一架构：每个页面只做一件事，每个控件只承担一种语义。样式不散落在页面里，统一经 `src/ui/tokens.ts` 与 `src/ui/` 组件产出。

## 1. Token

| 类别 | 来源 | 约定 |
|---|---|---|
| 颜色 | `nsh.json` 主题语义色 → `bg-*` / `text-*` / `border-*` | 不写裸色值；状态色只用 `primary` / `muted-foreground` / `warning` / `destructive` |
| 圆角 | `RADIUS`：`control`=`rounded-(--radius)`，`card`=`rounded-xl`，`pill`=`rounded-full` | 控件跟随全局 `--radius`；大表面（卡片、空状态）用 `borderCurve: "continuous"` 连续圆角 |
| 间距 | `SPACE`：`xs`=4 / `sm`=8 / `md`=12 / `lg`=16 / `xl`=24 | 全部为 4 的倍数，按嵌套关系取值（见 §2） |
| 文字 | `TEXT`：`pageTitle` / `cardTitle` / `label` / `body` / `muted` / `mono` / `error` / `warning` | 页面标题 18 半粗，卡片标题与标签 14，正文 14，次要与错误 12 |
| 控件外框 | `CONTROL` | 统一高 36、边框 `border-input`、聚焦 `focus-visible:border-ring` |

## 2. 间距语义（按嵌套层级）

| 层级 | 刻度 | 例 |
|---|---|---|
| 页面区块之间（卡片与卡片） | `xl` 24 | 密钥页三张卡、各页 `PageHeader` 与内容 |
| 卡片内边距 / 卡片内大块 | `lg` 16 | `Card` 的 `p-4`，页头与首块 |
| 同一组内元素（标签与控件、按钮组、列表行） | `md` 12 或 `sm` 8 | 表单纵向 `gap-3`，行内按钮 `gap-2` |
| 紧邻的图标与文字、徽标 | `xs` 4 | 侧栏项图标与标题 `gap-2.5`、字段错误提示 |

规则：子元素内缩不小于父容器内缩；同一卡片内上下左右使用同一档内缩（`p-4` 配 `gap-3/4`）；相邻兄弟间距 ≤ 父子间距，用间距表达归属而非分割线。

## 3. 组件语义

| 场景 | 组件 | 不用 |
|---|---|---|
| 主要动作 | `Button variant="primary"`，一个区域至多一个 | 多个主按钮并列 |
| 次要动作 | `Button variant="secondary"` | 用链接色文本代替按钮 |
| 破坏动作 | 列表/卡片内：`variant="danger"` 幽灵；确认：`AlertDialog` + `destructive` 按钮 | 直接执行、原生 confirm |
| 2–4 个互斥选项（算法、密钥长度、登录方式、认证方式、代理类型、主题） | `Segmented`（`ToggleGroup`，`aria-pressed`）；整组带 `accessibilityLabel`，选项标题保持互不重复 | 下拉框、单选圆点 |
| > 4 个选项或来源动态（登录私钥） | `Select` | 分段控件塞 6 项 |
| 页面级导航 | `Tabs` / `Tab`（`role=tablist`，方向键） | 一堆 `Toggle` 拼导航 |
| 表单字段 | `Field`（标签即无障碍名，错误内联在字段下） | 占位符当标签、常驻帮助文案 |
| 是 / 否、可含部分选中 | `Check`（支持 `indeterminate`） | 用按钮切换选中态 |
| 单个布尔设置（自动备份、最小化到托盘） | `Switch`（整行：左侧标签 + 右侧开关，即改即存） | 两项 `Segmented`、`Check` 冒充开关 |
| 多行代码 / 配置文件全文编辑 | `Editor`（`nsh/base`：等宽、行号、折叠、语法着色，固定高度容器） | 给 textarea 手写等宽样式 |
| 同一表单内的子分组（基础 / 代理 / 高级） | `border-t border-border pt-3` + `TEXT.label` 小标题，始终展开 | 嵌套卡片、折叠藏起常用项 |
| 状态标记 | `Badge`（neutral / primary / warning / destructive） | 彩色圆点、彩色正文 |
| 键值对（指纹、路径、日期） | `InfoRow`（等宽值用 `mono`） | 一段拼接文本 |
| 空列表 | `EmptyState`（一句事实 + 一个下一步动作） | 插图、解释性长文 |

## 4. Do / Don't

| Do | Don't |
|---|---|
| 卡片只放标题 + 控件，靠布局分组 | 卡片标题下再写一句副标题解释用途 |
| 标签写名词（`主机地址`、`登录方式`） | 标签写句子（`请输入要推送到的远程主机地址`） |
| 错误紧贴字段，校验失败时出现 | 顶部横幅罗列所有规则 |
| 低频说明折叠进 `AlertDialog` / 诊断结果 | 常驻提示条、帮助段落 |
| 一个动作一个动词（`推送公钥`、`重新扫描`） | `点击这里进行推送操作` |
| 禁用态表达"当前不可用" | 禁用态 + tooltip 解释为什么不可用（改用前置条件展示，如 `尚未生成密钥` 徽标） |
| 等宽字体只给指纹、路径、Host 行 | 正文用等宽 |
| 颜色只表达语义（警告 = `warning`） | 装饰性着色、渐变、阴影堆叠 |

## 5. 文案

- 保留：页面标题、卡片标题、字段标签、键值对、按钮动词、错误提示。
- 删除：标语、副标题、说明段落、空状态引导语。
- 必须出现的说明：写成书面陈述（`该主机未记录私钥路径，请改用密码`），不用口语与感叹号；优先放在 `AlertDialog` 正文或诊断列表，不常驻。

## 6. 新增组件的检查单

1. 颜色、圆角、间距、文字只取 `tokens.ts` 的常量或语义类。
2. 可交互元素有 `accessibilityLabel` 或可见标签，状态用 ARIA 变体（`aria-pressed:`、`selected:`、`checked:`、`indeterminate:`）。
3. 接受 `class` 透传用于布局，不在组件内写死外边距。
4. 事件与动态值以 getter 传入（NSH 组件只运行一次），不在组件内解构 props。
