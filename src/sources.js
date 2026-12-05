import './sources.css'
import { shelves } from './catalog.js'
import { coverFor } from './covers-data.js'
import { SOURCE_STORAGE_KEY, bookSourceKey } from './book-sources.js'

const SOURCES = ["Ray's Used", 'GR public library', 'Amazon', 'online used', 'other']

const STOP = new Set(['the', 'and', 'of', 'a', 'an', 'vol', 'vols', 'volume'])

function assetUrl(rel) {
  const base = import.meta.env.BASE_URL || '/'
  return `${base}${String(rel).replace(/^\//, '')}`
}

function simplifyTitle(title) {
  return String(title || '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/,?\s*vols?\.?\s*[IVXLC\d].*$/iu, '')
    .replace(/,?\s*volumes?\s+[IVXLC\d].*$/iu, '')
    .replace(/:\s*.*$/u, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function norm(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function primaryAuthor(author) {
  if (!author) return ''
  return author
    .replace(/^edited by\s+/i, '')
    .replace(/^associated with\s+/i, '')
    .replace(/^tr\.?\s+/i, '')
    .split(/[;(,/]/)[0]
    .replace(/\s+et al\.?/i, '')
    .trim()
}

function lastName(author) {
  const parts = primaryAuthor(author).split(/\s+/).filter(Boolean)
  return parts.length ? parts[parts.length - 1] : ''
}

function isbnFrom(meta) {
  const text = `${meta?.note || ''} ${meta?.sourceUrl || ''}`
  const labeled = text.match(/isbn[:\s/]*([0-9][0-9Xx\-\s]{8,20})/i)
  const raw = labeled?.[1]
  if (!raw) return null
  const clean = raw.replace(/[^0-9Xx]/g, '')
  return clean.length === 10 || clean.length === 13 ? clean : null
}

function bookKey(book) {
  return bookSourceKey(book.title, book.author)
}

const books = shelves.flatMap((shelf) =>
  shelf.books.map((book, index) => {
    const meta = coverFor(shelf.id, index)
    return {
      id: `${shelf.id}-${index}`,
      title: book.title,
      author: book.author,
      local: meta?.cover ? assetUrl(meta.cover) : null,
      coverId: meta?.coverId || null,
      isbn: isbnFrom(meta),
    }
  }),
)

function loadAnswers() {
  try {
    const raw = JSON.parse(localStorage.getItem(SOURCE_STORAGE_KEY) || '{}')
    if (!raw || typeof raw !== 'object') return {}
    const out = {}
    for (const [key, value] of Object.entries(raw)) {
      if (SOURCES.includes(value)) out[key] = value
    }
    return out
  } catch {
    return {}
  }
}

let answers = loadAnswers()
const firstOpen = books.findIndex((book) => !answers[bookKey(book)])
let index = firstOpen === -1 ? Math.max(0, books.length - 1) : firstOpen

let viewToken = 0
let tapLock = 0
const coverCache = new Map()

const home = document.getElementById('home')
const progress = document.getElementById('progress')
const exportBtn = document.getElementById('export')
const cover = document.getElementById('cover')
const placeholder = document.getElementById('placeholder')
const titleEl = document.getElementById('title')
const authorEl = document.getElementById('author')
const choices = document.getElementById('choices')
const backBtn = document.getElementById('back')

home.href = import.meta.env.BASE_URL || './'

for (const label of SOURCES) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'source'
  button.textContent = label
  button.dataset.source = label
  button.addEventListener('click', () => choose(label))
  choices.appendChild(button)
}

backBtn.addEventListener('click', () => {
  if (index <= 0) return
  index -= 1
  render()
})

exportBtn.addEventListener('click', () => {
  exportResults()
})

function taggedCount() {
  return books.filter((book) => answers[bookKey(book)]).length
}

function save() {
  localStorage.setItem(SOURCE_STORAGE_KEY, JSON.stringify(answers))
}

function choose(source) {
  const now = Date.now()
  if (now - tapLock < 320) return
  tapLock = now
  const book = books[index]
  if (!book) return
  answers[bookKey(book)] = source
  save()
  if (index < books.length - 1) index += 1
  render()
}

function render() {
  const book = books[index]
  if (!book) {
    titleEl.textContent = 'No books'
    return
  }
  const token = ++viewToken
  titleEl.textContent = book.title
  authorEl.textContent = book.author
  placeholder.textContent = book.title
  progress.textContent = `${taggedCount()} / ${books.length}`
  backBtn.disabled = index === 0
  const chosen = answers[bookKey(book)] || ''
  for (const button of choices.querySelectorAll('.source')) {
    const on = button.dataset.source === chosen
    button.classList.toggle('is-chosen', on)
    button.setAttribute('aria-pressed', on ? 'true' : 'false')
  }
  showCover(book, token)
}

function showPlaceholder() {
  cover.hidden = true
  placeholder.hidden = false
}

function showCover(book, token) {
  const cached = coverCache.get(book.id)
  placeholder.textContent = book.title
  if (typeof cached === 'string') {
    paintCover(cached, token)
    return
  }
  showPlaceholder()
  if (cached === false) return
  if (book.local) {
    const probe = new Image()
    probe.onload = () => {
      if (token !== viewToken) return
      if (probe.naturalWidth < 2) {
        resolveRemote(book, token)
        return
      }
      coverCache.set(book.id, book.local)
      paintCover(book.local, token)
    }
    probe.onerror = () => {
      if (token !== viewToken) return
      resolveRemote(book, token)
    }
    probe.src = book.local
    return
  }
  resolveRemote(book, token)
}

function paintCover(src, token) {
  if (token !== viewToken) return
  cover.src = src
  cover.hidden = false
  placeholder.hidden = true
}

async function resolveRemote(book, token) {
  let url = null
  try {
    url = await findOpenLibraryCover(book)
  } catch {
    return
  }
  if (url) coverCache.set(book.id, url)
  else coverCache.set(book.id, false)
  if (token !== viewToken) return
  if (url) paintCover(url, token)
  else showPlaceholder()
}

function imageOk(src) {
  return new Promise((resolve) => {
    const img = new Image()
    const timer = setTimeout(() => resolve(false), 8000)
    img.onload = () => {
      clearTimeout(timer)
      resolve(img.naturalWidth > 20)
    }
    img.onerror = () => {
      clearTimeout(timer)
      resolve(false)
    }
    img.referrerPolicy = 'no-referrer'
    img.src = src
  })
}

function authorMatches(catalogAuthor, names) {
  const last = norm(lastName(catalogAuthor))
  if (!last || last.length < 3) return true
  return norm((names || []).join(' ')).includes(last)
}

function titleScore(catalogTitle, docTitle) {
  const nt = norm(simplifyTitle(catalogTitle))
  const nd = norm(docTitle)
  if (!nt || !nd) return 0
  if (nt === nd) return 100
  const ntWords = nt.split(' ').filter((word) => word.length > 1 && !STOP.has(word))
  if (ntWords.length < 2) return 0
  if (nd.includes(nt)) return 70
  const ndWords = nd.split(' ').filter((word) => word.length > 1 && !STOP.has(word))
  const set = new Set(ntWords)
  const hit = ndWords.filter((word) => set.has(word)).length
  const recall = hit / ntWords.length
  const precision = hit / Math.max(ndWords.length, 1)
  if (recall >= 0.66 && precision >= 0.5) return 60
  return 0
}

function bestDoc(docs, book) {
  let best = null
  let bestScore = 0
  for (const doc of docs) {
    if (!authorMatches(book.author, doc.author_name)) continue
    const score = titleScore(book.title, doc.title)
    if (score > bestScore) {
      bestScore = score
      best = doc
    }
  }
  return bestScore ? best : null
}

async function searchDocs(params) {
  const res = await fetch(`https://openlibrary.org/search.json?${params}`)
  if (!res.ok) return []
  const data = await res.json()
  return data?.docs || []
}

async function findOpenLibraryCover(book) {
  const direct = []
  if (book.coverId) direct.push(`https://covers.openlibrary.org/b/id/${book.coverId}-L.jpg`)
  if (book.isbn) direct.push(`https://covers.openlibrary.org/b/isbn/${book.isbn}-L.jpg`)
  for (const url of direct) {
    if (await imageOk(url)) return url
  }

  const title = simplifyTitle(book.title).slice(0, 140)
  const author = lastName(book.author).slice(0, 60)
  const fields = 'title,author_name,cover_i,isbn'
  const queries = [
    new URLSearchParams({ title, author, limit: '8', fields }),
    new URLSearchParams({ q: `${title} ${author}`.trim(), limit: '8', fields }),
  ]
  for (const params of queries) {
    const docs = await searchDocs(params)
    const doc = bestDoc(docs, book)
    if (!doc) continue
    if (doc.cover_i && (await imageOk(`https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`))) {
      return `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
    }
    const isbns = (doc.isbn || []).slice(0, 2)
    for (const isbn of isbns) {
      const clean = String(isbn).replace(/[^0-9Xx]/g, '')
      if (clean.length !== 10 && clean.length !== 13) continue
      const url = `https://covers.openlibrary.org/b/isbn/${clean}-L.jpg`
      if (await imageOk(url)) return url
    }
  }
  return null
}

function resultsJson() {
  return JSON.stringify(
    books.map((book) => ({
      title: book.title,
      author: book.author,
      source: answers[bookKey(book)] || null,
    })),
    null,
    2,
  )
}

function downloadJson(json) {
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'book-sources.json'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2500)
}

async function exportResults() {
  const json = resultsJson()
  const copied = navigator.clipboard
    .writeText(json)
    .then(() => true)
    .catch(() => false)
  downloadJson(json)
  const didCopy = await copied
  const previous = exportBtn.textContent
  exportBtn.textContent = didCopy ? 'Copied' : 'Downloaded'
  exportBtn.classList.add('is-done')
  setTimeout(() => {
    exportBtn.textContent = previous
    exportBtn.classList.remove('is-done')
  }, 1600)
}

render()
