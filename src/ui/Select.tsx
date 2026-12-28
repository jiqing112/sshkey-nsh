// 下拉选择：包装 nsh/base 的 Select。trigger 自绘，chevron 为唯一图标。
// 与 Field 同构：标签 + 控件 + 可选帮助行，切换时高度稳定。
import { Image, Text, View } from "nsh";
import { Select as BaseSelect } from "nsh/base";
import chevronDown from "../assets/icons/chevron-down.svg";

export interface SelectOption<T extends string = string> {
  value: T;
  title: string;
}

export function Select<T extends string>(props: {
  label: string;
  options: SelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
  placeholder?: string;
  help?: string;
  disabled?: boolean;
  class?: string;
}) {
  const title = () => props.options.find((o) => o.value === props.value)?.title;
  return (
    <View class={`gap-2 ${props.class ?? ""}`}>
      <Text class="text-sm font-medium text-foreground">{props.label}</Text>
      <BaseSelect
        items={props.options}
        value={props.value}
        disabled={props.disabled}
        onChange={({ value }) => {
          if (value !== null) props.onChange(value as T);
        }}
        accessibilityLabel={props.label}
        popupClass="rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md"
        itemClass="rounded-(--radius) px-2 py-2 text-sm focus:bg-accent focus:text-accent-foreground"
        trigger={
          <View class="h-9 flex-row items-center justify-between gap-2 rounded-(--radius) border border-input px-3 transition-colors hover:bg-accent">
            <Text class={`text-sm ${title() ? "text-foreground" : "text-muted-foreground"}`}>
              {title() ?? props.placeholder ?? ""}
            </Text>
            <Image src={chevronDown} class="size-4 tint-muted-foreground" />
          </View>
        }
      />
      <If when={props.help}>
        <Text class="text-xs text-muted-foreground">{props.help}</Text>
      </If>
    </View>
  );
}
