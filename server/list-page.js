import { bad } from './util.js'

export function listPage(value) {
  if (value == null) return null
  const page = Number(value)
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw bad('Invalid page')
  return { page, size: 100, clause: `LIMIT 101 OFFSET ${(page - 1) * 100}` }
}

export function pageRows(rows, page) {
  return { rows: page && rows.length > page.size ? rows.slice(0, page.size) : rows,
    hasMore: Boolean(page && rows.length > page.size) }
}
