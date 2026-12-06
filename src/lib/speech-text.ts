/** Appends spoken text to what is already typed, with one space between, and tidies repeated spaces. Pure, so it is unit-tested. */
export function appendSpoken(current: string, spoken: string): string {
  const add = spoken.replace(/\s+/g, " ").trim();
  if (!add) return current;
  const base = current.replace(/[ \t]+$/g, "");
  if (!base) return add;
  return /\n$/.test(base) ? base + add : `${base} ${add}`;
}
