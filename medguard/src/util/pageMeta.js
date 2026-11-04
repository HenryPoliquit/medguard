import { site } from '@/config/site'

// What a search engine reads of a page, kept in step with the route. Google runs the JavaScript, so
// this reaches it. A link preview's crawler does not: it reads the tags in index.html, the same
// for every address.

function metaTag(name) {
  let tag = document.head.querySelector(`meta[name="${name}"]`)
  if (!tag) {
    tag = document.createElement('meta')
    tag.setAttribute('name', name)
    document.head.append(tag)
  }
  return tag
}

export function describePage(text) {
  metaTag('description').setAttribute('content', text || site.description)
}

// Firebase answers 200 for every address, so this is how a crawler learns a page is not there.
export function hideFromSearch() {
  metaTag('robots').setAttribute('content', 'noindex')
  document.head.querySelector('link[rel="canonical"]')?.remove()
}

export function setPageMeta(path, { description, noindex }) {
  describePage(description)
  if (noindex) { hideFromSearch(); return }
  document.head.querySelector('meta[name="robots"]')?.remove()
  let link = document.head.querySelector('link[rel="canonical"]')
  if (!link) {
    link = document.createElement('link')
    link.setAttribute('rel', 'canonical')
    document.head.append(link)
  }
  link.setAttribute('href', site.url + (path.replace(/\/+$/, '') || '/'))
}
