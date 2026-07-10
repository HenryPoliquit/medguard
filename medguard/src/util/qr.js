import jsQR from 'jsqr'

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not read the image file'))
    img.src = url
  })
}

// Decodes a QR code from an uploaded image file and returns its text payload
// (here, a patient identifier). Throws if no QR code is found.
export async function decodeQrFile(file) {
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const result = jsQR(data, width, height)
    if (!result) throw new Error('No QR code found in the image')
    return result.data.trim()
  } finally {
    URL.revokeObjectURL(url)
  }
}
