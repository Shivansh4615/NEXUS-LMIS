import { parse } from 'csv-parse/sync';
import fs from 'node:fs/promises';

export class CsvHeaderError extends Error {
  constructor(message, missingHeaders = [], foundHeaders = []) {
    super(message);
    this.name = 'CsvHeaderError';
    this.code = 'INVALID_CSV_HEADERS';
    this.missingHeaders = missingHeaders;
    this.foundHeaders = foundHeaders;
  }
}

/**
 * Safely parses CSV text and validates required headers.
 * @param {string} csvContent
 * @param {string[]} requiredHeaders
 * @returns {{ headers: string[], rows: Record<string, string>[] }}
 */
export function parseCsvWithHeaders(csvContent, requiredHeaders = []) {
  if (typeof csvContent !== 'string' || csvContent.trim().length === 0) {
    throw new CsvHeaderError('CSV content is empty', requiredHeaders, []);
  }

  const headerRecords = parse(csvContent, {
    bom: true,
    to_line: 1,
    trim: true,
    skip_empty_lines: true
  });

  const headers = headerRecords[0] || [];
  const headerSet = new Set(headers);
  const missingHeaders = requiredHeaders.filter((header) => !headerSet.has(header));

  if (missingHeaders.length > 0) {
    throw new CsvHeaderError(
      `Missing required CSV headers: ${missingHeaders.join(', ')}`,
      missingHeaders,
      headers
    );
  }

  const rows = parse(csvContent, {
    bom: true,
    columns: true,
    trim: true,
    skip_empty_lines: true,
    relax_column_count: false
  });

  return { headers, rows };
}

export async function readAndParseCsvFile(filePath, requiredHeaders = []) {
  const content = await fs.readFile(filePath, 'utf8');
  return parseCsvWithHeaders(content, requiredHeaders);
}
