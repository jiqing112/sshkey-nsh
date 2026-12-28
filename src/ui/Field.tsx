// 表单字段：标签 + 输入 + 错误行。标签即无障碍名；说明只保留校验错误，不常驻帮助文案。
import type { InputRef } from "nsh";
import { Text, View } from "nsh";
import { Input } from "nsh/base";
import { CONTROL, RADIUS, TEXT } from "./tokens";

export function Field(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  masked?: boolean;
  multiline?: boolean;
  placeholder?: string;
  returnKeyType?: "next" | "done";
  onSubmit?: () => void;
  ref?: (input: InputRef) => void;
  class?: string;
}) {
  return (
    <View class={`gap-2 ${props.class ?? ""}`}>
      <Text class={TEXT.label}>{props.label}</Text>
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
        class={`${CONTROL} ${RADIUS.control} ${props.multiline ? "min-h-20 py-2" : ""} ${
          props.error ? "border-destructive" : ""
        }`}
      />
      <If when={props.error}>
        <Text class={TEXT.error}>{props.error}</Text>
      </If>
    </View>
  );
}
