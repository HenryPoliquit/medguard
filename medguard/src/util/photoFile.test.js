import { afterEach, describe, expect, it, vi } from 'vitest'
import { prepareBoxPhoto } from './photoFile'

// jsdom has no createImageBitmap and no canvas, so both are stood in for: what these hold is what
// the code asks of them. Task 6 of the plan proves the real thing in a browser, sideways phone
// photo and all.
function stage({ width, height, decodeFails = false, blob = new Blob(['abc'], { type: 'image/jpeg' }) }) {
  const log = []
  const bitmap = { width, height, close: vi.fn() }
  vi.stubGlobal('createImageBitmap', vi.fn(() => (decodeFails ? Promise.reject(new Error('cannot decode')) : Promise.resolve(bitmap))))
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      set fillStyle(v) { log.push(['fillStyle', v]) },
      fillRect: (...a) => log.push(['fillRect', ...a]),
      drawImage: (_, ...a) => log.push(['drawImage', ...a]),
    }),
    toBlob: vi.fn((done) => done(blob)),
  }
  vi.spyOn(document, 'createElement').mockImplementation(() => canvas)
  return { bitmap, canvas, log }
}

const FILE = new Blob(['photo'])

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('prepareBoxPhoto', () => {
  it('a large photo comes down to 1200 px on its long side', async () => {
    const wide = stage({ width: 4000, height: 3000 })
    await prepareBoxPhoto(FILE)
    expect([wide.canvas.width, wide.canvas.height]).toEqual([1200, 900])

    const tall = stage({ width: 3000, height: 4000 })
    await prepareBoxPhoto(FILE)
    expect([tall.canvas.width, tall.canvas.height]).toEqual([900, 1200])

    const small = stage({ width: 800, height: 600 })
    await prepareBoxPhoto(FILE)
    expect([small.canvas.width, small.canvas.height]).toEqual([800, 600])
  })

  it('a transparent image gets a white background', async () => {
    const { log } = stage({ width: 800, height: 600 })
    await prepareBoxPhoto(FILE)
    expect(log).toEqual([
      ['fillStyle', '#fff'],
      ['fillRect', 0, 0, 800, 600],
      ['drawImage', 0, 0, 800, 600],
    ])
  })

  it('it asks for a JPEG at 0.85 and returns bare base64', async () => {
    const { canvas, bitmap } = stage({ width: 800, height: 600 })
    expect(await prepareBoxPhoto(FILE)).toBe('YWJj')
    expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.85)
    expect(bitmap.close).toHaveBeenCalled()
  })

  it("a file the browser can't read rejects as unreadable", async () => {
    stage({ width: 0, height: 0, decodeFails: true })
    await expect(prepareBoxPhoto(FILE)).rejects.toMatchObject({ code: 'unreadable' })
  })

  it('a canvas that gives nothing back rejects as unreadable', async () => {
    const { bitmap } = stage({ width: 800, height: 600, blob: null })
    await expect(prepareBoxPhoto(FILE)).rejects.toMatchObject({ code: 'unreadable' })
    expect(bitmap.close).toHaveBeenCalled()
  })
})
