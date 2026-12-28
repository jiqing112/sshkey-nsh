// 操作记录：等宽、按行追加。空态为一行矮条，不占据版面。
import { Scroll, Text, View } from "nsh";
import { allLogLines, formatLogLine } from "../lib/log";

export function LogView(props: { class?: string }) {
  const filled = () => allLogLines().length > 0;
  return (
    <View
      style={{ borderCurve: "continuous" }}
      class={`rounded-lg border border-border bg-muted/40 p-2 ${props.class ?? ""}`}
    >
      <Scroll class={filled() ? "h-36" : "h-5"}>
        <View class="gap-1">
          <Each of={allLogLines()} key={(line) => `${line.at}-${line.text}`}>
            {(line) => <Text class="font-mono text-xs text-muted-foreground">{formatLogLine(line())}</Text>}
          </Each>
          <If when={!filled()}>
            <Text class="font-mono text-xs text-muted-foreground">暂无记录</Text>
          </If>
        </View>
      </Scroll>
    </View>
  );
}
