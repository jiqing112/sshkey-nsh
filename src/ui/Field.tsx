// 表单字段：标签 + 输入 + 校验行。标签即无障碍名，说明文字按需出现，不常驻。
import type { InputRef } from "nsh";
import { Text, View } from "nsh";
import { Input } from "nsh/base";

export function Field(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  help?: string;
  masked?: boolean;
  multiline?: boolean;
  placeholder?: string;
  returnKeyType?: "next" | "done";
  onSubmit?: () => void;
  ref?: (input: InputRef) => void;
  class?: string;
}) {
  const message = () => props.error ?? props.help;
  return (
    <View class={`gap-2 ${props.class ?? ""}`}>
      <Text class="text-sm font-medium text-foreground">{props.label}</Text>
      <Input
        ref={props.ref}
        value={props.value}
        onChange={({ value }) => props.onChange(value)}
        onSubmit={() => props.onSubmit?.()}
        accessibilityLabel={props.label}
        masked={props.masked}
        multiline={props.multiline}
        placeholder={props.placeholder}
        returnKeyType={props.returnKeyType}
        class={`rounded-(--radius) border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground transition-colors ${
          props.multiline ? "min-h-20" : "h-9"
        } ${props.error ? "border-destructive" : "border-input focus-visible:border-ring"}`}
      />
      <If when={message()}>
        <Text class={`text-xs ${props.error ? "text-destructive" : "text-muted-foreground"}`}>{message()}</Text>
      </If>
    </View>
  );
}
