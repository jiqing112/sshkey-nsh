// 开关：设置项的二态切换。包装 nsh/base 的 Switch；标签即无障碍名。
import { Text, View } from "nsh";
import { Switch as BaseSwitch } from "nsh/base";

export function Switch(props: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  class?: string;
}) {
  return (
    <View class={`flex-row items-center justify-between gap-4 ${props.class ?? ""}`}>
      <Text class="text-sm text-foreground">{props.label}</Text>
      <BaseSwitch
        checked={props.checked}
        disabled={props.disabled}
        onChange={({ checked }) => props.onChange(checked)}
        accessibilityLabel={props.label}
        trackClass="h-5 w-9 rounded-full bg-muted transition-colors checked:bg-primary disabled:opacity-40"
        thumbClass="size-4 rounded-full bg-background shadow-xs transition-transform checked:translate-x-4"
      />
    </View>
  );
}
