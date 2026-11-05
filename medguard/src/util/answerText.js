import { h } from 'vue'

// The model writes a little Markdown, and the chat showed its marks (found on live, 2026-11-05: 22
// of the last evaluation's 34 answers held **bold**). These become elements, never HTML, so nothing
// a model writes can run as markup, and anything that is not one of these marks stays as written.
const INLINE = /\*\*(.+?)\*\*|(?<![\w*])\*(?![\s*])(.+?)(?<![\s*])\*(?![\w*])/g

function inline(text) {
  const out = []
  let at = 0
  for (const m of text.matchAll(INLINE)) {
    if (m.index > at) out.push(text.slice(at, m.index))
    out.push(m[1] ? h('strong', inline(m[1])) : h('em', inline(m[2])))
    at = m.index + m[0].length
  }
  if (at < text.length) out.push(text.slice(at))
  return out
}

export function AnswerText({ text }) {
  const out = []
  let para = null
  let list = null
  const endPara = () => { if (para) out.push(h('p', inline(para.join('\n')))); para = null }
  const endList = () => { if (list) out.push(h(list.tag, list.attrs, list.items)); list = null }

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) { endPara(); continue } // A blank line ends a paragraph, but not a list.
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) { endPara(); endList(); continue }

    const item = raw.match(/^(\s*)(?:[*-]|(\d+)\.)\s+(.+)$/)
    if (item) {
      endPara()
      const tag = item[2] ? 'ol' : 'ul'
      if (list?.tag !== tag) { endList(); list = { tag, attrs: item[2] ? { start: item[2] } : {}, items: [] } }
      list.items.push(h('li', item[1].length >= 2 ? { class: 'answer-sub' } : {}, inline(item[3])))
      continue
    }

    endList()
    const head = line.match(/^#{1,6}\s+(.+)$/)
    if (head) { endPara(); out.push(h('p', { class: 'answer-head' }, inline(head[1]))); continue }
    (para ??= []).push(line)
  }
  endPara()
  endList()
  return out
}
AnswerText.props = ['text']
