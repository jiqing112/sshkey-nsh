// 空状态：一句状态 + 可选的下一步操作。
import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { RADIUS, TEXT } from "./tokens";

export function EmptyState(props: { title: string; children?: JSX.Element; class?: string }) {
  return (
    <View
      style={{ borderCurve: "continuous" }}
      class={`items-center gap-3 ${RADIUS.card} border border-dashed border-border px-6 py-10 ${props.class ?? ""}`}
    >
      <Text class={TEXT.body}>{props.title}</Text>
      <If when={props.children}>
        <View class="flex-row items-center gap-2">{props.children!}</View>
      </If>
    </View>
  );
}
