import entries from './data/book-sources.json'

/** Same localStorage key the tagging page writes. */
export const SOURCE_STORAGE_KEY = 'library-book-sources'

/** Exact key the tagger stores and exports: title, newline, author. */
export function bookSourceKey(title, author) {
  return `${title ?? ''}\n${author ?? ''}`
}

const DISPLAY = new Map([
  ["ray's used", "Ray's Used"],
  ['gr public library', 'GR Public Library'],
  ['amazon', 'Amazon'],
  ['online used', 'Online Used'],
])

function loose(value) {
  return String(value ?? '')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

function looseKey(title, author) {
  return `${loose(title)}\n${loose(author)}`
}

/** Map a stored tagger value to the detail-view label. "other" and blanks show nothing. */
export function displaySource(raw) {
  if (typeof raw !== 'string') return ''
  return DISPLAY.get(loose(raw)) || ''
}

function indexRows(list) {
  const exact = new Map()
  const looseHits = new Map()
  if (!Array.isArray(list)) return { exact, loose: new Map() }
  for (const row of list) {
    if (!row || typeof row !== 'object') continue
    const title = row.title
    const author = row.author
    if (typeof title !== 'string' || typeof author !== 'string') continue
    const source = row.source ?? null
    exact.set(bookSourceKey(title, author), source)
    const key = looseKey(title, author)
    const prev = looseHits.get(key)
    if (!prev) looseHits.set(key, { source, count: 1 })
    else prev.count += 1
  }
  const looseMap = new Map()
  for (const [key, hit] of looseHits) {
    if (hit.count === 1) looseMap.set(key, hit.source)
  }
  return { exact, loose: looseMap }
}

const fileIndex = indexRows(entries)

function readLocalAnswers() {
  try {
    const raw = JSON.parse(localStorage.getItem(SOURCE_STORAGE_KEY) || '{}')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    return raw
  } catch {
    return {}
  }
}

function lookup(index, title, author) {
  const exact = bookSourceKey(title, author)
  if (index.exact.has(exact)) return { found: true, source: index.exact.get(exact) }
  const soft = looseKey(title, author)
  if (index.loose.has(soft)) return { found: true, source: index.loose.get(soft) }
  return { found: false, source: null }
}

/**
 * Label for the detail view. A row in book-sources.json wins, including
 * "other" and null (those show nothing). localStorage fills in only when
 * the file has no row for the book.
 */
export function sourceLabelFor(title, author) {
  const fromFile = lookup(fileIndex, title, author)
  if (fromFile.found) return displaySource(fromFile.source)

  const local = readLocalAnswers()
  const rows = Object.entries(local).map(([key, source]) => {
    const splitAt = key.indexOf('\n')
    const rowTitle = splitAt === -1 ? key : key.slice(0, splitAt)
    const rowAuthor = splitAt === -1 ? '' : key.slice(splitAt + 1)
    return { title: rowTitle, author: rowAuthor, source }
  })
  return displaySource(lookup(indexRows(rows), title, author).source)
}
