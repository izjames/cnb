export const FRAME_CONFIG = {
  bleed: 0.015,
  ratios: {
    'nine-sixteen': {
      src: '/frames/rcy-frame-9x16-rect.png',
      width: 1152,
      height: 2048,
      window: { left: 0.06, top: 0.1322, width: 0.88, height: 0.8031 },
    },
    'three-four': {
      src: '/frames/rcy-frame-3x4-rect.png',
      width: 1536,
      height: 2048,
      window: { left: 0.06, top: 0.1762, width: 0.88, height: 0.7375 },
    },
    square: {
      src: '/frames/rcy-frame-1x1-rect.png',
      width: 2048,
      height: 2048,
      window: { left: 0.06, top: 0.235, width: 0.88, height: 0.65 },
    },
  },
}

const frameImagePromises = new Map()

export function getFrameWindowRect(ratio) {
  const frame = FRAME_CONFIG.ratios[ratio]
  if (!frame) throw new Error(`Unsupported photo ratio: ${ratio}`)

  const bleedX = frame.width * FRAME_CONFIG.bleed
  const bleedY = frame.height * FRAME_CONFIG.bleed
  return {
    x: frame.width * frame.window.left - bleedX,
    y: frame.height * frame.window.top - bleedY,
    width: frame.width * frame.window.width + bleedX * 2,
    height: frame.height * frame.window.height + bleedY * 2,
  }
}

export function loadTemplateFrame(ratio) {
  const frame = FRAME_CONFIG.ratios[ratio]
  if (!frame) throw new Error(`Unsupported photo ratio: ${ratio}`)

  if (!frameImagePromises.has(ratio)) {
    const image = new Image()
    const promise = new Promise((resolve, reject) => {
      image.onload = resolve
      image.onerror = () => reject(new Error(`Unable to load template frame: ${frame.src}`))
      image.src = frame.src
    }).then(async () => {
      if (typeof image.decode === 'function') await image.decode()
      if (image.naturalWidth !== frame.width || image.naturalHeight !== frame.height) {
        throw new Error(
          `Template frame has unexpected dimensions: ${image.naturalWidth}x${image.naturalHeight}`,
        )
      }
      return image
    }).catch(error => {
      frameImagePromises.delete(ratio)
      throw error
    })
    frameImagePromises.set(ratio, promise)
  }

  return frameImagePromises.get(ratio)
}

export async function preloadTemplateFrames() {
  await Promise.all(Object.keys(FRAME_CONFIG.ratios).map(async ratio => {
    try {
      await loadTemplateFrame(ratio)
    } catch (error) {
      console.error(`Unable to preload ${ratio} template frame:`, error)
    }
  }))
}