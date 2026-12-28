// 样式化按钮：包装 nsh/base 的 Button。variant/size 是唯一的定制入口，
// 颜色一律来自主题 Token，间距取 4 的倍数。默认不随容器拉伸，stretch 时占满一行。
import { Text } from "nsh";
import { Button as BaseButton } from "nsh/base";

export type ButtonVariant = "primary" | "secondary" | "destructive" | "danger" | "ghost";
export type ButtonSize = "sm" | "md";

const VARIANT_CLASS: Record<ButtonVariant, { box: string; text: string }> = {
  primary: { box: "bg-primary hover:bg-primary/90", text: "text-primary-foreground" },
  secondary: { box: "bg-muted hover:bg-muted/70", text: "text-foreground" },
  destructive: { box: "bg-destructive hover:bg-destructive/90", text: "text-primary-foreground" },
  danger: { box: "bg-transparent hover:bg-destructive/10", text: "text-destructive" },
  ghost: { box: "bg-transparent hover:bg-muted/60", text: "text-muted-foreground hover:text-foreground" },
};

const SIZE_CLASS: Record<ButtonSize, { box: string; text: string }> = {
  sm: { box: "px-2.5 py-1", text: "text-xs" },
  md: { box: "px-4 py-2", text: "text-sm" },
};

export function Button(props: {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  busy?: boolean;
  stretch?: boolean;
  testID?: string;
  class?: string;
}) {
  const variant = () => props.variant ?? "secondary";
  const size = () => props.size ?? "md";
  return (
    <BaseButton
      testID={props.testID}
      onPress={props.onPress}
      disabled={props.disabled}
      busy={props.busy}
      class={`${props.stretch ? "self-stretch" : "self-start"} flex-row items-center justify-center gap-2 rounded-(--radius) font-medium transition-colors active:opacity-80 disabled:opacity-40 ${
        VARIANT_CLASS[variant()].box
      } ${SIZE_CLASS[size()].box} ${props.class ?? ""}`}
    >
      <Text class={`font-medium transition-colors ${VARIANT_CLASS[variant()].text} ${SIZE_CLASS[size()].text}`}>
        {props.label}
      </Text>
    </BaseButton>
  );
}
