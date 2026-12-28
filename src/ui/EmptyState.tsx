// 空状态：说明「为什么是空的」以及下一步能做什么。
import type { JSX } from "nsh";
import { Text, View } from "nsh";

export function EmptyState(props: { title: string; hint?: string; children?: JSX.Element; class?: string }) {
  return (
    <View
      style={{ borderCurve: "continuous" }}
      class={`items-center gap-2 rounded-xl border border-dashed border-border bg-muted/20 px-6 py-10 ${props.class ?? ""}`}
    >
      <Text class="text-sm font-medium text-foreground">{props.title}</Text>
      <If when={props.hint}>
        <Text class="max-w-lg text-center text-xs text-muted-foreground">{props.hint}</Text>
      </If>
      <If when={props.children}>
        <View class="mt-2 flex-row items-center gap-2">{props.children!}</View>
      </If>
    </View>
  );
}
