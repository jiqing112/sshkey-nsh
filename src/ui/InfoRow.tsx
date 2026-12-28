// 键值信息行：固定宽度标签 + 值。详情面板与摘要区共用。
import { Text, View } from "nsh";
import { TEXT } from "./tokens";

export function InfoRow(props: { label: string; value: string; mono?: boolean; class?: string }) {
  return (
    <View class={`flex-row items-start gap-2 ${props.class ?? ""}`}>
      <Text class="w-16 shrink-0 text-xs text-muted-foreground">{props.label}</Text>
      <Text class={`flex-1 ${props.mono ? "font-mono text-xs text-foreground" : TEXT.body}`}>{props.value}</Text>
    </View>
  );
}
