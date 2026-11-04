import { beforeEach, describe, expect, it } from 'vitest'
import { site } from '@/config/site'
import { describePage, hideFromSearch, setPageMeta } from './pageMeta'

const description = () => document.head.querySelector('meta[name="description"]')?.getAttribute('content')
const canonicals = () => [...document.head.querySelectorAll('link[rel="canonical"]')].map((l) => l.getAttribute('href'))
const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content')

beforeEach(() => { document.head.innerHTML = '' })

describe('what a search engine reads of a page', () => {
  it('gives a page its own description, and the site one when it has none', () => {
    setPageMeta('/compare', { description: 'Two boxes.' })
    expect(description()).toBe('Two boxes.')
    // Otherwise the page left behind would go on describing this one.
    setPageMeta('/check', {})
    expect(description()).toBe(site.description)
  })

  it('lets a page that has loaded its medicine say so', () => {
    setPageMeta('/medicines/warfarin', {})
    describePage('On record for Warfarin.')
    expect(description()).toBe('On record for Warfarin.')
    expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1)
  })

  // The same pages also answer on firebaseapp.com, and Compare carries its picks in the query.
  it('names one address for a page, on the site domain, with no trailing slash', () => {
    setPageMeta('/compare/', {})
    setPageMeta('/compare', {})
    expect(canonicals()).toEqual([`${site.url}/compare`])
    setPageMeta('/', {})
    expect(canonicals()).toEqual([`${site.url}/`])
  })

  // Firebase answers 200 for every address, so nothing else tells a crawler a page is not there.
  it('hides a page that does not exist from search, and names no address for it', () => {
    setPageMeta('/compare', {})
    setPageMeta('/nothing-here', { noindex: true })
    expect(robots()).toBe('noindex')
    expect(canonicals()).toEqual([])
  })

  it('hides a medicine that turned out not to exist', () => {
    setPageMeta('/medicines/xyzzy', {})
    hideFromSearch()
    expect(robots()).toBe('noindex')
    expect(canonicals()).toEqual([])
  })

  it('does not leave the next page hidden', () => {
    setPageMeta('/nothing-here', { noindex: true })
    setPageMeta('/compare', {})
    expect(robots()).toBeUndefined()
    expect(canonicals()).toEqual([`${site.url}/compare`])
  })
})
