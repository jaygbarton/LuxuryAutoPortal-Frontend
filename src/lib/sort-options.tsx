import * as React from "react";
export function optionLabel(node: React.ReactNode): string {
  return React.Children.toArray(node)
    .map((child) =>
      typeof child === "string" || typeof child === "number"
        ? String(child)
        : React.isValidElement<{ children?: React.ReactNode }>(child)
          ? optionLabel(child.props.children)
          : "",
    )
    .join(" ")
    .trim();
}
const collator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});
export function compareOptionLabels(a: string, b: string) {
  const name = (s: string) => s.replace(/^(?:19|20)\d{2}\s+(?=[A-Za-z])/, "");
  return collator.compare(name(a), name(b)) || collator.compare(a, b);
}
function priority(value: unknown, label: string) {
  const v = String(value ?? "").toLowerCase();
  if (v === "" || v === "__empty_option__") return -5;
  if (v === "uber") return -4;
  if (v === "na" || v === "n/a") return -3;
  if (
    /^(all|allcars|all_cars|none|unassigned)$/.test(v) ||
    /^(all |select |choose |no selection)/i.test(label)
  )
    return -2;
  return 0;
}
/**
 * Lists whose order means something. Alphabetizing them scrambled the
 * choices: shirt sizes read "L, M, S, XL, XS, XXL" and months "April, August,
 * December…". When every real option of a list is a size, a month, a weekday
 * or a clock time, the list keeps the order it was written in.
 */
const NATURAL_ORDERS: RegExp[] = [
  /^(?:xxs|xs|s|m|l|xl|xxl|xxxl|[2-5]xl|x-?small|small|medium|large|x-?large)$/i,
  /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+\d{4})?$/i,
  /^(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?$/i,
  /^\d{1,2}(?::\d{2})?\s*(?:am|pm)$/i,
];
export function hasNaturalOrder(labels: string[]): boolean {
  const real = labels.map((label) => label.trim()).filter(Boolean);
  return real.length > 1 && NATURAL_ORDERS.some((order) => real.every((label) => order.test(label)));
}

/** Sort within groups without changing option values, keys or event handlers. */
export function sortOptionNodes(children: React.ReactNode): React.ReactNode[] {
  const flatten = (nodes: React.ReactNode): React.ReactNode[] =>
    React.Children.toArray(nodes).flatMap((child) =>
      React.isValidElement<{ children?: React.ReactNode }>(child) &&
      child.type === React.Fragment
        ? flatten(child.props.children)
        : [child],
    );
  const nodes = flatten(children);
  const options = nodes.filter(
    (child) =>
      React.isValidElement<any>(child) && child.props.value !== undefined,
  ) as React.ReactElement<any>[];
  const labelOf = (option: React.ReactElement<any>): string => option.props.textValue || optionLabel(option.props.children);
  // Placeholders and the like still come first; a list with a natural order keeps the rest as written.
  const written = new Map(options.map((option, position) => [option, position]));
  const keepWritten = hasNaturalOrder(options.filter((option) => priority(option.props.value, labelOf(option)) === 0).map(labelOf));
  options.sort((a, b) => {
    const x = labelOf(a), y = labelOf(b);
    return (
      priority(a.props.value, x) - priority(b.props.value, y) ||
      (keepWritten ? written.get(a)! - written.get(b)! : compareOptionLabels(x, y))
    );
  });
  let index = 0;
  return nodes.map((child) =>
    React.isValidElement<any>(child) && child.props.value !== undefined
      ? options[index++]
      : child,
  );
}
