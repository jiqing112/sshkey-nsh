// 分段选择：同一时刻只有一个选项生效（算法、认证方式等）。
// 基于 nsh/base 的 ToggleGroup，键盘方向键可在选项间移动。
import { Text } from "nsh";
import { Toggle, ToggleGroup } from "nsh/base";
import type { SelectOption } from "./Select";

export function Segmented<T extends string>(props: {
  options: SelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  class?: string;
}) {
  return (
    <ToggleGroup
      axis="horizontal"
      class={`flex-row rounded-(--radius) bg-muted p-1 ${props.class ?? ""}`}
    >
      <Each of={props.options} key={(o) => o.value}>
        {(o) => (
          <Toggle
            pressed={props.value === o().value}
            accessibilityLabel={o().title}
            onChange={({ pressed }) => {
              if (pressed) props.onChange(o().value);
            }}
            class="group h-7 flex-1 flex-row items-center justify-center rounded-(--radius) transition-colors hover:bg-background/60 aria-pressed:bg-background aria-pressed:shadow-xs"
          >
            <Text class="text-sm text-muted-foreground group-aria-pressed:font-medium group-aria-pressed:text-foreground">
              {o().title}
            </Text>
          </Toggle>
        )}
      </Each>
    </ToggleGroup>
  );
}
