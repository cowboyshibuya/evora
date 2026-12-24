/** Stops a spreadsheet from running text as a formula. Numbers are safe. */
const safe = (value: unknown) => {
  const text = String(value ?? "");
  return /^[=+@\-\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)
    ? `'${text}`
    : text;
};
export function csv(columns: string[], rows: Record<string, unknown>[]) {
  const encode = (v: unknown) => `"${safe(v).replaceAll('"', '""')}"`;
  return (
    "\uFEFF" +
    [columns, ...rows.map((row) => columns.map((c) => row[c]))]
      .map((cells) => cells.map(encode).join(","))
      .join("\r\n")
  );
}
