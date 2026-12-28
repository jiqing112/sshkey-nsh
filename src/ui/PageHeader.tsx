// 页头：标题 + 一句话说明 + 右侧页面级操作。
import type { JSX } from "nsh";
import { Text, View } from "nsh";

export function PageHeader(props: { title: string; description?: string; children?: JSX.Element }) {
  return (
    <View class="flex-row items-start gap-4">
      <View class="flex-1 gap-1">
        <Text role="header" class="text-lg font-semibold text-foreground">
          {props.title}
        </Text>
        <If when={props.description}>
          <Text class="text-sm text-muted-foreground">{props.description}</Text>
        </If>
      </View>
      <If when={props.children}>
        <View class="flex-row items-center gap-2">{props.children!}</View>
      </If>
    </View>
  );
}
