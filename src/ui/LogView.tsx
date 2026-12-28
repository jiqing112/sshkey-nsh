// 操作记录：等宽按行追加，按级别着色；空态只占一行。
import { Scroll, Text, View } from "nsh";
import { clearLog, allLogLines, type LogLevel } from "../lib/log";
import { Button } from "./Button";
import { RADIUS, TEXT } from "./tokens";

const LEVEL_CLASS: Record<LogLevel, string> = {
  info: "text-muted-foreground",
  ok: "text-foreground",
  warn: "text-warning",
  error: "text-destructive",
};

export function LogView(props: { class?: string }) {
  const filled = () => allLogLines().length > 0;
  return (
    <View
      style={{ borderCurve: "continuous" }}
      class={`gap-1.5 ${RADIUS.control} border border-border bg-muted/30 px-3 py-2 ${props.class ?? ""}`}
    >
      <View class="flex-row items-center justify-between">
        <Text class="text-xs font-medium text-muted-foreground">操作记录</Text>
        <If when={filled()}>
          <Button label="清空" size="sm" variant="ghost" onPress={() => clearLog()} />
        </If>
      </View>
      <Scroll class={filled() ? "h-24" : "h-5"}>
        <View class="gap-1">
          <Each of={allLogLines()} key={(line) => String(line.id)}>
            {(line) => (
              <View class="flex-row items-start gap-2">
                <Text class={`font-mono text-xs text-muted-foreground`}>{line().at}</Text>
                <Text class={`flex-1 font-mono text-xs ${LEVEL_CLASS[line().level]}`}>{line().text}</Text>
              </View>
            )}
          </Each>
          <If when={!filled()}>
            <Text class={TEXT.mono}>暂无记录</Text>
          </If>
        </View>
      </Scroll>
    </View>
  );
}
