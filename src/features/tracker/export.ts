import { File, Paths } from 'expo-file-system'
import * as MailComposer from 'expo-mail-composer'
import * as Sharing from 'expo-sharing'

export type CsvValue = string | number | boolean | null | undefined

/** RFC 4180 CSV: quote fields containing commas, quotes or newlines; neutralise spreadsheet formulas. */
export function toCsv(columns: string[], rows: CsvValue[][]): string {
  const cell = (v: CsvValue) => {
    let s = v === null || v === undefined ? '' : String(v)
    if (/^[=+\-@]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [columns, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

export function csvFileName(name: string) {
  const day = new Date().toISOString().slice(0, 10)
  return `seeker-tracker-${name}-${day}.csv`
}

/** Writes the CSV to the app cache (local only) and opens the phone's mail app with it attached. */
export async function exportCsvByEmail(opts: {
  name: string
  subject: string
  columns: string[]
  rows: CsvValue[][]
  body?: string
}): Promise<'mail' | 'share'> {
  const file = new File(Paths.cache, csvFileName(opts.name))
  file.create({ overwrite: true })
  file.write(toCsv(opts.columns, opts.rows))
  const body =
    opts.body ??
    `Seeker Tracker export: ${opts.rows.length} rows. The CSV file is attached.\n\nSent from Seeker Tracker Pro (seekertracker.com).`
  if (await MailComposer.isAvailableAsync()) {
    await MailComposer.composeAsync({ subject: opts.subject, body, attachments: [file.uri] })
    return 'mail'
  }
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: opts.subject })
  return 'share'
}
