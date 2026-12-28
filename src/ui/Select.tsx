// 下拉选择：包装 nsh/base 的 Select。用于 5 个以上的选项集合（如密钥列表）。
// 2–4 个互斥选项用 Segmented，不用下拉。
import { Image, Text, View } from "nsh";
import { Select as BaseSelect } from "nsh/base";
import chevronDown from "../assets/icons/chevron-down.svg";
import { CONTROL, RADIUS, TEXT } from "./tokens";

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
  disabled?: boolean;
  class?: string;
}) {
  const title = () => props.options.find((o) => o.value === props.value)?.title;
  return (
    <View class={`gap-2 ${props.class ?? ""}`}>
      <Text class={TEXT.label}>{props.label}</Text>
      <BaseSelect
        items={props.options}
        value={props.value}
        disabled={props.disabled}
        onChange={({ value }) => {
          if (value !== null) props.onChange(value as T);
        }}
        accessibilityLabel={props.label}
        popupClass={`${RADIUS.control} border border-border bg-popover p-1 text-popover-foreground shadow-md`}
        itemClass={`${RADIUS.control} px-2 py-2 text-sm focus:bg-accent focus:text-accent-foreground`}
        trigger={
          <View
            class={`${CONTROL} ${RADIUS.control} flex-row items-center justify-between gap-2 hover:bg-accent`}
          >
            <Text class={`text-sm ${title() ? "text-foreground" : "text-muted-foreground"}`}>
              {title() ?? props.placeholder ?? ""}
            </Text>
            <Image src={chevronDown} class="size-4 tint-muted-foreground" />
          </View>
        }
      />
    </View>
  );
}
