// 状态徽标：短状态/分类标签（正常/警告/失败、使用中/已废弃、备份类型）。始终带文字，不单靠颜色。
import { Text, View } from "nsh";

export type BadgeTone = "neutral" | "primary" | "warning" | "destructive";

const TONE_BOX: Record<BadgeTone, string> = {
  neutral: "bg-muted",
  primary: "bg-primary/10",
  warning: "bg-warning/10",
  destructive: "bg-destructive/10",
};

const TONE_TEXT: Record<BadgeTone, string> = {
  neutral: "text-muted-foreground",
  primary: "text-primary",
  warning: "text-warning",
  destructive: "text-destructive",
};

export function Badge(props: { label: string; tone?: BadgeTone; class?: string }) {
  const tone = () => props.tone ?? "neutral";
  return (
    <View class={`self-start rounded-md px-1.5 py-0.5 ${TONE_BOX[tone()]} ${props.class ?? ""}`}>
      <Text class={`text-xs font-medium ${TONE_TEXT[tone()]}`}>{props.label}</Text>
    </View>
  );
}
