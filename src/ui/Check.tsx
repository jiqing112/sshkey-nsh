// 复选框：包装 nsh/base 的 Checkbox。用于行多选与开关型选项。
import { Text, View } from "nsh";
import { Checkbox as BaseCheckbox } from "nsh/base";

export function Check(props: {
  label?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  accessibilityLabel?: string;
  class?: string;
}) {
  return (
    <BaseCheckbox
      checked={props.checked}
      onChange={({ checked }) => props.onChange(checked)}
      accessibilityLabel={props.accessibilityLabel ?? props.label ?? ""}
      class={`flex-row items-center gap-2 ${props.class ?? ""}`}
      indicatorClass="size-4 items-center justify-center rounded border border-border transition-colors checked:border-primary checked:bg-primary"
      indicator={<Text class="text-xs text-primary-foreground">{"✓"}</Text>}
    >
      <If when={props.label}>
        <Text class="text-sm text-foreground">{props.label}</Text>
      </If>
    </BaseCheckbox>
  );
}
