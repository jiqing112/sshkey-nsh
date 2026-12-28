// 卡片：语义分组容器。圆角取 RADIUS.card，内缩 16，组内间距 12。
import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { RADIUS, SPACE, TEXT } from "./tokens";

export function Card(props: { title?: string; headerRight?: JSX.Element; children: JSX.Element; class?: string }) {
  const hasHeader = () => !!(props.title || props.headerRight);
  return (
    <View
      style={{ borderCurve: "continuous" }}
      class={`${SPACE.md} ${RADIUS.card} border border-border bg-card p-4 ${props.class ?? ""}`}
    >
      <If when={hasHeader()}>
        <View class="flex-row items-center gap-3">
          <If when={props.title}>
            <Text role="header" class={`flex-1 ${TEXT.cardTitle}`}>
              {props.title}
            </Text>
          </If>
          <If when={props.headerRight}>{props.headerRight!}</If>
        </View>
      </If>
      {props.children}
    </View>
  );
}
