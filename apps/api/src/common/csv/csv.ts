export type CsvCell = string | number | null | undefined;

const FORMULA_PREFIX = /^[=+@\t\r]/;
const PLAIN_NUMBER = /^-?\d+(?:\.\d+)?$/;

export function escapeCsvCell(value: CsvCell): string {
  const text = value === null || value === undefined ? "" : String(value);
  const risky =
    FORMULA_PREFIX.test(text) ||
    (text.startsWith("-") && !PLAIN_NUMBER.test(text));
  const guarded = risky ? `'${text}` : text;

  return /[",\r\n]/.test(guarded)
    ? `"${guarded.replace(/"/g, '""')}"`
    : guarded;
}

export function toCsv(headers: string[], rows: CsvCell[][]): string {
  return [headers, ...rows]
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\r\n")
    .concat("\r\n");
}
