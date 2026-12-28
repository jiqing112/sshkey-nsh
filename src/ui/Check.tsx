// 复选框：独立开关与列表多选。支持半选（全选时部分选中）。
import { Text } from "nsh";
import { Checkbox as BaseCheckbox } from "nsh/base";

export function Check(props: {
  label?: string;
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  accessibilityLabel?: string;
  class?: string;
}) {
  return (
    <BaseCheckbox
      checked={props.checked}
      indeterminate={props.indeterminate}
      onChange={({ checked }) => props.onChange(checked)}
      accessibilityLabel={props.accessibilityLabel ?? props.label ?? ""}
      class={`flex-row items-center gap-2 ${props.class ?? ""}`}
      indicatorClass="size-4 items-center justify-center rounded border border-border transition-colors checked:border-primary checked:bg-primary indeterminate:border-primary indeterminate:bg-primary"
      indicator={
        <Text class="text-xs text-primary-foreground">{props.indeterminate ? "–" : "✓"}</Text>
      }
    >
      <If when={props.label}>
        <Text class="text-sm text-foreground">{props.label}</Text>
      </If>
    </BaseCheckbox>
  );
}
