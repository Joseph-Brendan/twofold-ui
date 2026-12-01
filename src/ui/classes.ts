export function joinClassNames(
  ...names: readonly (string | false | null | undefined)[]
): string {
  return names
    .filter(
      (name): name is string => typeof name === "string" && name.length > 0,
    )
    .join(" ");
}
