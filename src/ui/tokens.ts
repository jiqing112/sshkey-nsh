// 全局设计 Token：圆角、间距刻度、文字角色。组件与页面只引用这里的常量或语义类，
// 不写裸色值、不写体系外的间距与圆角。语义约定见 DESIGN.md。

/** 圆角：控件跟随全局 --radius；卡片大一级；胶囊/圆点用 pill。 */
export const RADIUS = {
  control: "rounded-(--radius)",
  card: "rounded-xl",
  pill: "rounded-full",
} as const;

/** 间距刻度（4 的倍数）：2=8 相邻控件，3=12 同组元素，4=16 容器内缩与区块，6=24 页面区块之间。 */
export const SPACE = {
  xs: "gap-1",
  sm: "gap-2",
  md: "gap-3",
  lg: "gap-4",
  xl: "gap-6",
} as const;

/** 文字角色：页面标题 / 卡片标题 / 标签 / 正文 / 次要 / 等宽 / 错误 / 警告。 */
export const TEXT = {
  pageTitle: "text-lg font-semibold text-foreground",
  cardTitle: "text-sm font-semibold text-card-foreground",
  label: "text-sm font-medium text-foreground",
  body: "text-sm text-foreground",
  muted: "text-xs text-muted-foreground",
  mono: "font-mono text-xs text-muted-foreground",
  error: "text-xs text-destructive",
  warning: "text-xs text-warning",
} as const;

/** 输入控件外框：统一高度、圆角、边框与聚焦态。 */
export const CONTROL = "h-9 border border-input px-3 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus-visible:border-ring";
