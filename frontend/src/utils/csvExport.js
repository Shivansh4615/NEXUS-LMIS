/**
 * Neutralizes spreadsheet formula injection (CWE-1236) and safely quotes RFC 4180 CSV cells.
 */
export function escapeCsvCell(rawValue) {
  if (rawValue === null || rawValue === undefined) return '';
  let str = String(rawValue);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(headers = [], rows = []) {
  const lines = [headers.map((h) => escapeCsvCell(h.label)).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCsvCell(typeof h.value === 'function' ? h.value(row) : row[h.key])).join(','));
  }
  return lines.join('\r\n');
}

export function triggerCsvDownload(filename, csvText) {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
