// 状态徽标：短标签，仅用于状态、分类与计数。颜色表达语义，但不单独承担语义（始终带文字）。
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
