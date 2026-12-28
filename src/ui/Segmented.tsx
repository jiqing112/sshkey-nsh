// 分段选择：2–4 个互斥选项（算法、登录方式），基于 nsh/base 的 ToggleGroup。
// 选项超过 4 个改用 Select。
import { Text } from "nsh";
import { Toggle, ToggleGroup } from "nsh/base";
import type { SelectOption } from "./Select";
import { RADIUS } from "./tokens";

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
      accessibilityLabel={props.accessibilityLabel}
      class={`h-9 flex-row ${RADIUS.control} bg-muted p-1 ${props.class ?? ""}`}
    >
      <Each of={props.options} key={(o) => o.value}>
        {(o) => (
          <Toggle
            pressed={props.value === o().value}
            accessibilityLabel={o().title}
            onChange={({ pressed }) => {
              if (pressed) props.onChange(o().value);
            }}
            class={`group h-7 flex-1 flex-row items-center justify-center ${RADIUS.control} transition-colors hover:bg-background/60 aria-pressed:bg-background aria-pressed:shadow-xs`}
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
