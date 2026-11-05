import { afterEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import BoxPhoto from './BoxPhoto.vue'

enableAutoUnmount(afterEach)

const URL = 'https://firebasestorage.googleapis.com/v0/b/b/o/medicine-photos%2Fa.jpg?alt=media'
const box = (over = {}) => mount(BoxPhoto, {
  props: { url: URL, credit: 'Photo: MedGuard', name: 'Biogesic, 500 mg Tablet', ...over },
})

describe('BoxPhoto', () => {
  it('names the box, loads lazily and holds its space', () => {
    const img = box().find('img')
    expect(img.attributes('alt')).toBe('Box of Biogesic, 500 mg Tablet')
    expect(img.attributes('src')).toBe(URL)
    expect(img.attributes('loading')).toBe('lazy')
    expect(img.attributes('width')).toBe('120')
    expect(img.attributes('height')).toBe('120')
  })

  it('links to the full image in a new tab', () => {
    const a = box().find('a')
    expect(a.attributes('href')).toBe(URL)
    expect(a.attributes('target')).toBe('_blank')
    expect(a.attributes('rel')).toBe('noopener noreferrer')
    expect(a.find('img').exists()).toBe(true)
  })

  it('says it is an example, and credits it', () => {
    expect(box().find('figcaption').text()).toBe('Example packaging; it may differ. Photo: MedGuard')
  })

  it('a photo that fails to load takes its caption with it', async () => {
    const w = box()
    await w.find('img').trigger('error')
    expect(w.find('img').exists()).toBe(false)
    expect(w.text()).toBe('')
  })

  it('a new photo after a failed one is tried', async () => {
    const w = box()
    await w.find('img').trigger('error')
    await w.setProps({ url: `${URL}&next` })
    expect(w.find('img').attributes('src')).toBe(`${URL}&next`)
  })
})
