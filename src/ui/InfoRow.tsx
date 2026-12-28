// 键值信息行：左侧固定宽度标签 + 右侧值。用于详情面板与摘要区。
import { Text, View } from "nsh";

export function InfoRow(props: { label: string; value: string; mono?: boolean; class?: string }) {
  return (
    <View class={`flex-row items-start gap-2 ${props.class ?? ""}`}>
      <Text class="w-16 shrink-0 text-xs text-muted-foreground">{props.label}</Text>
      <Text class={`flex-1 text-foreground ${props.mono ? "font-mono text-xs" : "text-sm"}`}>{props.value}</Text>
    </View>
  );
}
