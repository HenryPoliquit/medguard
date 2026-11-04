import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { site } from './site'

const html = readFileSync('index.html', 'utf8')
const doc = new DOMParser().parseFromString(html, 'text/html')
const named = (name) => doc.querySelector(`meta[name="${name}"]`)?.getAttribute('content')
const og = (property) => doc.querySelector(`meta[property="og:${property}"]`)?.getAttribute('content')

// A link preview's crawler runs no JavaScript, so these are what a shared link shows.
describe('the tags in the page as it is served', () => {
  it('describes the site in the words the router falls back to, short enough for a results page', () => {
    expect(named('description')).toBe(site.description)
    expect(site.description.length).toBeLessThanOrEqual(160)
  })

  it('gives a shared link a title, a description and a picture', () => {
    expect(og('site_name')).toBe(site.name)
    expect(og('type')).toBe('website')
    expect(og('title')).toMatch(/^MedGuard/)
    expect(og('description')).toBe(site.description)
    expect(og('image:alt')).toBeTruthy()
    expect(named('twitter:card')).toBe('summary_large_image')
  })

  it('points at a picture that exists, on the site, at the size it says', () => {
    expect(og('image')).toBe(`${site.url}/og-image.png`)
    const png = readFileSync('public/og-image.png')
    const size = [png.readUInt32BE(16), png.readUInt32BE(20)]
    expect(size).toEqual([Number(og('image:width')), Number(og('image:height'))])
    expect(size).toEqual([1200, 630])
  })

  // Every address serves this one file, so any of these would say the same of every page: a
  // canonical or og:url would send every shared page to Home, and Google may skip a noindex page
  // without running the JavaScript that could take it off again.
  it('says nothing that is true of only one page', () => {
    expect(doc.querySelector('link[rel="canonical"]')).toBeNull()
    expect(og('url')).toBeUndefined()
    expect(named('robots')).toBeUndefined()
  })

  it('matches the page colour in a phone browser bar', () => {
    const css = readFileSync('src/assets/medguard.css', 'utf8')
    expect(css).toContain(`--surface-page:  ${named('theme-color')};`)
  })

  // iOS Safari turns a run of digits into a call link, and these pages are full of licence and
  // registration numbers.
  it('stops a phone turning a licence number into a call link', () => {
    expect(named('format-detection')).toBe('telephone=no')
  })

  it('never names another product domain', () => {
    expect(html).not.toContain('medguard.app')
    expect(site.url).not.toContain('medguard.app')
  })
})
