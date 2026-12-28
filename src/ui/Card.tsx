// 卡片容器：语义分组单元。连续圆角，内缩 16（4 的倍数），组间 12。
import type { JSX } from "nsh";
import { Text, View } from "nsh";

export function Card(props: { title?: string; children: JSX.Element; class?: string }) {
  return (
    <View
      style={{ borderCurve: "continuous" }}
      class={`gap-3 rounded-xl border border-border bg-card p-4 ${props.class ?? ""}`}
    >
      <If when={props.title}>
        <Text role="header" class="text-sm font-semibold text-card-foreground">
          {props.title}
        </Text>
      </If>
      {props.children}
    </View>
  );
}
