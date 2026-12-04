export function fmtUsd(v: number | null | undefined, opts: { compact?: boolean } = {}) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  if (opts.compact && Math.abs(v) >= 1000) {
    const units: [number, string][] = [
      [1e12, 'T'],
      [1e9, 'B'],
      [1e6, 'M'],
      [1e3, 'K'],
    ]
    for (const [n, s] of units) if (Math.abs(v) >= n) return `$${(v / n).toFixed(v / n >= 100 ? 0 : 2)}${s}`
  }
  if (v === 0) return '$0'
  const abs = Math.abs(v)
  const digits = abs >= 1 ? 2 : abs >= 0.01 ? 4 : abs >= 0.0001 ? 6 : 8
  return `$${v.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: abs >= 1 ? 2 : 0 })}`
}

export function fmtNum(v: number | null | undefined, digits = 2) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  return v.toLocaleString('en-US', { maximumFractionDigits: digits })
}

export function fmtPct(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}%`
}

export function timeAgo(iso: string | null | undefined) {
  if (!iso) return ''
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`
  return new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function short(addr: string, n = 4) {
  return addr.length > n * 2 + 3 ? `${addr.slice(0, n)}…${addr.slice(-n)}` : addr
}

export function daysSince(iso: string | null | undefined) {
  return iso ? (Date.now() - Date.parse(iso)) / 86400000 : null
}
