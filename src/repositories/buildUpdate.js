/**
 * Build the SET part of an UPDATE from an allow-list of columns.
 * Column names are only put into SQL after the allow-list check.
 * @param {string[]} allowedColumns
 * @param {Record<string, unknown>} fields
 * @returns {{ setSql: string, values: unknown[] }}
 */
export function buildUpdateSet(allowedColumns, fields) {
  const keys = Object.keys(fields ?? {});
  if (keys.length === 0) {
    throw new Error("No fields to update");
  }
  const unknown = keys.filter((key) => !allowedColumns.includes(key));
  if (unknown.length > 0) {
    throw new Error(`Unknown column(s): ${unknown.join(", ")}`);
  }
  return {
    setSql: keys.map((key) => `${key} = ?`).join(", "),
    values: keys.map((key) => (fields[key] === undefined ? null : fields[key])),
  };
}
