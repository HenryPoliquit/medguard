// The canvas drops all metadata (location never leaves the browser) and applies EXIF orientation.
// JPEG, because Safari's canvas cannot write WebP and silently gives a PNG.
const LONG_SIDE = 1200

const unreadable = (cause) => Object.assign(new Error('This image could not be read.', { cause }), { code: 'unreadable' })

const base64Of = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result.split(',')[1])
  reader.onerror = () => reject(unreadable(reader.error))
  reader.readAsDataURL(blob)
})

export async function prepareBoxPhoto(file) {
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch (cause) {
    throw unreadable(cause)
  }
  try {
    const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const context = canvas.getContext('2d')
    // A transparent PNG would come out on black.
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.85) })
    if (!blob) throw unreadable()
    return await base64Of(blob)
  } finally {
    bitmap.close()
  }
}
