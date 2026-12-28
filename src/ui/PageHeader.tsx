// 页头：页面标题 + 右侧页面级操作。不加副标题与说明。
import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { TEXT } from "./tokens";

export function PageHeader(props: { title: string; children?: JSX.Element }) {
  return (
    <View class="flex-row items-center gap-4">
      <Text role="header" class={`flex-1 ${TEXT.pageTitle}`}>
        {props.title}
      </Text>
      <If when={props.children}>
        <View class="flex-row items-center gap-2">{props.children!}</View>
      </If>
    </View>
  );
}
