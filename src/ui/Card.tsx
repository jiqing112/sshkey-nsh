// 卡片容器：语义分组单元。连续圆角，内缩 16（4 的倍数），组间 12。
// 可选 title / subtitle 与右上角 headerRight 操作区。
import type { JSX } from "nsh";
import { Text, View } from "nsh";

export function Card(props: {
  title?: string;
  subtitle?: string;
  headerRight?: JSX.Element;
  children: JSX.Element;
  class?: string;
}) {
  const hasHeader = () => !!(props.title || props.subtitle || props.headerRight);
  return (
    <View
      style={{ borderCurve: "continuous" }}
      class={`gap-3 rounded-xl border border-border bg-card p-4 ${props.class ?? ""}`}
    >
      <If when={hasHeader()}>
        <View class="flex-row items-start gap-3">
          <View class="flex-1 gap-0.5">
            <If when={props.title}>
              <Text role="header" class="text-sm font-semibold text-card-foreground">
                {props.title}
              </Text>
            </If>
            <If when={props.subtitle}>
              <Text class="text-xs text-muted-foreground">{props.subtitle}</Text>
            </If>
          </View>
          <If when={props.headerRight}>{props.headerRight!}</If>
        </View>
      </If>
      {props.children}
    </View>
  );
}
