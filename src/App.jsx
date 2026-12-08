import { useRef, useState, useEffect, useLayoutEffect, useCallback } from 'react'
import './App.css'
import {
  SHOW_LOGO,
  SHOW_LOGOS_ON_CAMERA,
  SHARED_DEVICE,
} from './config.js'
import {
  FRAME_CONFIG,
  getFrameWindowRect,
  loadTemplateFrame,
  preloadTemplateFrames,
} from './frames.js'
import {
  addGalleryPhoto,
  clearGalleryPhotos,
  deleteGalleryPhoto,
  listGalleryPhotos,
  updateGalleryPhoto,
} from './photoGalleryStore.js'

const badgeBack = '/animation/badge-back.png'
const butidStill = '/animation/butid-still.png'
const butidWaveSrc = '/animation/butid-wave.webm'
const butidDiveSrc = '/animation/butid-dive.webm'
const butidDiveLongSrc = '/animation/butid-dive-long.webm'
const butidPeekRightSrc = '/animation/butid-peek-right.webm'
const butidPeekLeftSrc = '/animation/butid-peek-left.webm'
const butidPointUpSrc = '/animation/butid-pointing-up.webm'
const butidPhotographerSrc = '/animation/butid-photographer.webm'
const butidHappySpinSrc = '/animation/butid-happy-spin.webm'
const butidJumpSrc = '/animation/butid-jump.webm'
const butidDanceSrc = '/animation/butid-dance-placard.webm'
const butidSaluteSrc = '/animation/butid-salute.webm'
const butidPhotographerWebpSrc = '/animation/butid-photographer.webp'
const butidPhotographer3sWebpSrc = '/animation/butid-photographer-from-088.webp'
const butidPhotographerOffWebpSrc = '/animation/butid-photographer-from-350.webp'
const butidHappySpinWebpSrc = '/animation/butid-happy-spin.webp'
const badgeRibbon = '/animation/badge-ribbon.png'
const cameraTemplate = SHOW_LOGOS_ON_CAMERA
  ? '/rcy-template-logo.png'
  : '/rcy-template-nologo.png'
const CAMERA_TEMPLATE_SIZE = 2048

const UPLOAD_ENDPOINT = '/api/upload-photo'
const MAX_UPLOAD_REQUEST_BYTES = 4 * 1024 * 1024
const MAX_UPLOAD_WIDTH = 1080

const TNC_SKIP_KEY = 'tnc_skip_v1'
const TUTORIAL_SEEN_KEY = 'photoTutorialSeen'
const PHOTO_RATIO_STORAGE_KEY = 'photoRatio'
const PHOTO_TIMER_STORAGE_KEY = 'photoTimerSeconds'
const PHOTO_TEMPLATE_STORAGE_KEY = 'usePhotoTemplate'
const PHOTO_TIMER_OPTIONS = [0, 3, 5, 10]
const BUTID_FLASH_TIME = 3.88
const BUTID_CAPTURE_SPOT_STORAGE_KEY = 'butidLastCaptureSpot'
const BUTID_PHOTOGRAPHER_HEIGHT = 220
const BUTID_PHOTOGRAPHER_ASPECT = 718 / 924
const BUTID_MAX_PHOTOGRAPHER_WIDTH = BUTID_PHOTOGRAPHER_HEIGHT * 1.1 * BUTID_PHOTOGRAPHER_ASPECT
const CAMERA_LOGO_BLOCK_RATIO = 0.22
const PHOTO_RATIOS = [
  { label: '9:16', value: 'nine-sixteen', ratio: 9 / 16, ratioUnits: [9, 16] },
  { label: '3:4', value: 'three-four', ratio: 3 / 4, ratioUnits: [3, 4] },
  { label: '1:1', value: 'square', ratio: 1, ratioUnits: [1, 1] },
]
const TUTORIAL_STEPS = [
  {
    target: 'camera-tools',
    title: 'Camera controls',
    description: 'This button shows or hides your camera settings.',
  },
  {
    target: 'flash',
    title: 'Flash',
    description: 'Turn on your camera flash when it is available. If this button is disabled, your camera does not support flash here.',
  },
  {
    target: 'timer',
    title: 'Timer',
    description: 'Choose a countdown so you have time to get into position.',
  },
  {
    target: 'ratio',
    title: 'Photo shape',
    description: 'Tap to cycle through the available photo shapes.',
  },
  {
    target: 'grid',
    title: 'Grid',
    description: 'Show or hide guide lines to help position your photo.',
  },
  {
    target: 'template',
    title: 'Template',
    description: 'Turn the photo template on or off before you take a picture.',
  },
  {
    target: 'switch-camera',
    title: 'Switch camera',
    description: 'Switch between the front and back cameras.',
  },
  {
    target: 'gallery',
    title: 'Photo gallery',
    description: 'Open your recent photos here. The thumbnail becomes available after you take a photo.',
  },
  {
    target: 'shutter',
    title: 'Take a photo',
    description: 'Tap the red button to take your photo. You can review it and choose to save or retake it.',
  },
]

function createPhotoId() {
  return globalThis.crypto?.randomUUID?.()
    ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function canvasToBlob(canvas, type = 'image/png', quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('Could not create an image file from the photo.'))
    }, type, quality)
  })
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : ''
      const separator = dataUrl.indexOf(',')
      if (separator < 0) {
        reject(new Error('Could not prepare the photo for upload.'))
        return
      }
      resolve(dataUrl.slice(separator + 1))
    }
    reader.onerror = () => reject(reader.error || new Error('Could not read the photo file.'))
    reader.readAsDataURL(blob)
  })
}

function blobToCanvas(blob) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    const objectUrl = URL.createObjectURL(blob)
    const finish = callback => {
      URL.revokeObjectURL(objectUrl)
      callback()
    }

    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      if (!context) {
        finish(() => reject(new Error('Could not prepare the photo for upload.')))
        return
      }
      context.drawImage(image, 0, 0)
      finish(() => resolve(canvas))
    }
    image.onerror = () => finish(() => reject(new Error('Could not read the saved photo.')))
    image.src = objectUrl
  })
}

async function createUploadRequestBody(canvas, councilName) {
  if (!canvas.width || !canvas.height) {
    throw new Error('The photo has no image data.')
  }

  let width = Math.min(canvas.width, MAX_UPLOAD_WIDTH)
  let height = Math.round(canvas.height * width / canvas.width)

  for (let attempt = 0; attempt < 12; attempt += 1) {
    const resizedCanvas = document.createElement('canvas')
    resizedCanvas.width = width
    resizedCanvas.height = height
    const context = resizedCanvas.getContext('2d')
    if (!context) throw new Error('Could not prepare the photo for upload.')
    context.drawImage(canvas, 0, 0, width, height)

    const blob = await canvasToBlob(resizedCanvas, 'image/jpeg', 0.92)
    if (blob.type !== 'image/jpeg') {
      throw new Error('This browser could not encode the photo as JPEG.')
    }
    const fileData = await blobToBase64(blob)
    const body = JSON.stringify({
      fileData,
      councilName,
      fileType: 'image/jpeg',
    })
    const requestSize = new Blob([body]).size
    if (requestSize <= MAX_UPLOAD_REQUEST_BYTES) {
      console.info(
        `Photo upload size: ${(requestSize / 1024 / 1024).toFixed(2)} MB (${width}x${height} JPEG)`,
      )
      return body
    }

    width = Math.floor(width * 0.85)
    height = Math.round(canvas.height * width / canvas.width)
  }

  throw new Error('Could not reduce the photo below the 4 MB upload limit.')
}

async function readUploadResponse(response) {
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.toLowerCase().includes('application/json')) {
    await response.text()
    throw new Error(`Upload failed (server error ${response.status}). Please try again.`)
  }

  let result
  try {
    result = await response.json()
  } catch {
    throw new Error(`Upload failed: the server returned invalid JSON (HTTP ${response.status}). Please try again.`)
  }
  if (!response.ok) {
    throw new Error(result.error || `Upload failed (HTTP ${response.status}). Please try again.`)
  }
  return result
}

function canSharePhotoFile(photo) {
  if (
    !photo
    || typeof File === 'undefined'
    || typeof navigator.share !== 'function'
    || typeof navigator.canShare !== 'function'
  ) return false
  const file = new File([photo.blob], `rcy-photo-${photo.createdAt}.png`, {
    type: photo.blob.type || 'image/png',
  })
  return navigator.canShare({ files: [file] })
}

function getCropRect(width, height, ratio) {
  const sourceRatio = width / height
  const targetRatio = ratio

  if (sourceRatio > targetRatio) {
    const cropWidth = height * targetRatio
    return { x: (width - cropWidth) / 2, y: 0, width: cropWidth, height }
  }

  const cropHeight = width / targetRatio
  return { x: 0, y: (height - cropHeight) / 2, width, height: cropHeight }
}

function getPhotoCanvasSize(crop, ratio) {
  const ratioUnits = PHOTO_RATIOS.find(option => option.ratio === ratio)?.ratioUnits
  if (!ratioUnits) {
    throw new Error(`Unsupported photo ratio: ${ratio}`)
  }

  const scale = Math.max(1, Math.round(Math.min(
    crop.width / ratioUnits[0],
    crop.height / ratioUnits[1],
  )))
  return {
    width: ratioUnits[0] * scale,
    height: ratioUnits[1] * scale,
  }
}

function createFramedPhotoCanvas(rawPhoto, ratio, frameImage) {
  const frame = FRAME_CONFIG.ratios[ratio]
  const window = getFrameWindowRect(ratio)
  const output = document.createElement('canvas')
  output.width = frame.width
  output.height = frame.height
  const context = output.getContext('2d')
  if (!context) throw new Error('Could not prepare the photo template.')

  const crop = getCropRect(rawPhoto.width, rawPhoto.height, window.width / window.height)
  context.fillStyle = '#fff'
  context.fillRect(0, 0, output.width, output.height)
  context.drawImage(
    rawPhoto,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    window.x,
    window.y,
    window.width,
    window.height,
  )
  context.drawImage(frameImage, 0, 0, frame.width, frame.height)
  return output
}

function getLandscapeAnimationScale(stageRect) {
  if (window.innerWidth <= window.innerHeight) return 1
  const topControls = [...document.querySelectorAll('.top-bar, .camera-tools')]
    .map(element => element.getBoundingClientRect())
    .filter(rect => rect.height > 0)
    .map(rect => rect.bottom)
  const bottomControls = [...document.querySelectorAll('.shutter-row, .preview-actions, .result-done-row, .status')]
    .map(element => element.getBoundingClientRect())
    .filter(rect => rect.height > 0)
    .map(rect => rect.top)
  const safeTop = Math.max(8, ...topControls)
  const safeBottom = Math.min(window.innerHeight - 8, ...bottomControls)
  const availableHeight = Math.max(
    0,
    Math.min(stageRect.height, safeBottom - safeTop) - 16,
  )
  return Math.min(1, availableHeight / 330)
}

function normalizePhotoRatio(value) {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toLowerCase()
  if (['full', 'original'].includes(normalized)) return 'nine-sixteen'
  if (['16:9', '16-9', 'sixteen-nine'].includes(normalized)) return 'nine-sixteen'
  if (['9:16', '9-16', 'nine-sixteen'].includes(normalized)) return 'nine-sixteen'
  return PHOTO_RATIOS.find(option => (
    option.value === normalized
    || option.label.toLowerCase() === normalized
    || option.label.replace(':', '-') === normalized
  ))?.value ?? null
}

function getStoredPhotoRatio() {
  const queryRatio = normalizePhotoRatio(new URLSearchParams(window.location.search).get('ratio'))
  if (queryRatio) return queryRatio

  for (const [storageName, getStorage] of [
    ['local storage', () => window.localStorage],
    ['session storage', () => window.sessionStorage],
  ]) {
    try {
      const ratio = normalizePhotoRatio(getStorage().getItem(PHOTO_RATIO_STORAGE_KEY))
      if (ratio) return ratio
    } catch (error) {
      console.warn(`Unable to read photo ratio from ${storageName}:`, error)
    }
  }
  return 'three-four'
}

function getStoredTimerPreference() {
  try {
    const storedValue = localStorage.getItem(PHOTO_TIMER_STORAGE_KEY)
    if (storedValue === null) return 0
    const timerSeconds = Number(storedValue)
    return Number.isFinite(timerSeconds) && timerSeconds >= 0 ? timerSeconds : 0
  } catch (error) {
    console.warn(`Unable to read ${PHOTO_TIMER_STORAGE_KEY} from local storage:`, error)
    return 0
  }
}

function getStoredTemplatePreference() {
  try {
    const storedValue = localStorage.getItem(PHOTO_TEMPLATE_STORAGE_KEY)
    return storedValue === null ? true : storedValue !== 'false'
  } catch (error) {
    console.warn(`Unable to read ${PHOTO_TEMPLATE_STORAGE_KEY} from local storage:`, error)
    return true
  }
}

function getButidVideoName(video) {
  const source = video?.currentSrc || video?.src || ''
  return source.split('/').pop()?.split('?')[0] || 'unknown.webm'
}

function getPhotographerTime(timerSeconds, elapsedSeconds) {
  if (timerSeconds === 0) return 3.5 + elapsedSeconds
  if (timerSeconds < BUTID_FLASH_TIME) {
    return BUTID_FLASH_TIME - timerSeconds + elapsedSeconds
  }
  return Math.max(0, elapsedSeconds - (timerSeconds - BUTID_FLASH_TIME))
}

const COUNCILS = [
  { name: 'Beguin High School Senior & Senior Plus Red Cross Youth Council',                   code: 'BeguinHS-SeniorPlus-CRCYC' },
  { name: 'Bibincahan Community Red Cross Youth Council',                                      code: 'Bibincahan-CRCY' },
  { name: 'Bicol University - Gubat Campus College Red Cross Youth Council',                  code: 'BU-Gubat-CRCYC' },
  { name: 'Bulan Community Red Cross Youth Council',                                          code: 'Bulan-CRCY' },
  { name: 'Estenias Red Cross Youth Council',                                                 code: 'Estenias-CRCY' },
  { name: 'Rawis Senior High School Senior Plus Red Cross Youth Council',                     code: 'RawisSHS-SeniorPlus-CRCYC' },
  { name: 'Salog Community Red Cross Youth Council',                                          code: 'Salog-CRCY' },
  { name: 'Sorsogon College of Criminology Inc. College Red Cross Youth Council',             code: 'SCC-Inc-CRCYC' },
  { name: 'Sorsogon National High School Senior & Senior Plus Red Cross Youth Council',       code: 'SNHS-SeniorPlus-CRCYC' },
  { name: 'Sorsogon State University - Bulan Campus College Red Cross Youth Council',         code: 'SorSU-Bulan-CRCYC' },
  { name: 'Sorsogon State University - Castilla Campus College Red Cross Youth Council',      code: 'SorSU-Castilla-CRCYC' },
  { name: 'Sorsogon State University - Sorsogon City Campus College Red Cross Youth Council', code: 'SorSU-SorsogonCity-CRCYC' },
  { name: 'St. Louise De Marillac College of Sorsogon Inc. College Red Cross Youth Council',  code: 'SLMCS-Inc-CRCYC' },
  { name: 'The Lewis College College Red Cross Youth Council',                                code: 'TLC-CRCYC' },
  { name: 'Veritas College Inc. College Red Cross Youth Council',                             code: 'Veritas-CRCYC' },
]

const BUTID_DIVE_STORAGE_KEY = 'butidLastDive'
const BUTID_TARGET_STORAGE_KEY = 'butidLastTarget'
const BUTID_DIVE_TARGETS = ['ribbon', 'button', 'away']
const withAssetVersion = (source, version) => (
  `${source}${source.includes('?') ? '&' : '?'}v=${version}`
)
const withPlayableButidFallback = (source, version = 1) => {
  if (
    source.endsWith('.webm')
    && !document.createElement('video').canPlayType('video/webm; codecs="vp9"')
  ) {
    const mp4Source = source.replace(/\.webm$/, '.mp4')
    return withAssetVersion(mp4Source, version)
  }
  return withAssetVersion(source, version)
}
const preloadButidWebps = () => [
  butidPhotographerWebpSrc,
  butidPhotographer3sWebpSrc,
  butidPhotographerOffWebpSrc,
  butidHappySpinWebpSrc,
].map(source => {
  const image = new Image()
  image.src = withAssetVersion(source, 1)
  image.decode().catch(error => {
    console.error(`Unable to preload ${source.split('/').pop()}:`, error)
  })
  return image
})
const DIVE_VARIANT_BUCKETS = [
  { key: 'no-left', flip: false, side: 'left', min: -12, max: -4 },
  { key: 'no-center', flip: false, side: 'center', min: -4, max: 4 },
  { key: 'no-right', flip: false, side: 'right', min: 4, max: 12 },
  { key: 'yes-left', flip: true, side: 'left', min: -12, max: -4 },
  { key: 'yes-center', flip: true, side: 'center', min: -4, max: 4 },
  { key: 'yes-right', flip: true, side: 'right', min: 4, max: 12 },
]

function getButidDiveVariant() {
  let lastVariant = null
  try {
    lastVariant = JSON.parse(window.localStorage.getItem(BUTID_DIVE_STORAGE_KEY) || 'null')
  } catch (error) {
    console.warn('Unable to read the previous Butid dive variant:', error)
  }

  const choices = DIVE_VARIANT_BUCKETS.filter(bucket => (
    bucket.key !== lastVariant?.bucket
  ))
  const bucket = choices[Math.floor(Math.random() * choices.length)]
    || DIVE_VARIANT_BUCKETS[Math.floor(Math.random() * DIVE_VARIANT_BUCKETS.length)]
  const shiftX = bucket.min + Math.random() * (bucket.max - bucket.min)
  const variant = {
    flip: bucket.flip,
    shiftX,
    tilt: -4 + Math.random() * 8,
    size: 0.85 + Math.random() * 0.25,
    bucket: bucket.key,
  }

  try {
    window.localStorage.setItem(BUTID_DIVE_STORAGE_KEY, JSON.stringify(variant))
  } catch (error) {
    console.warn('Unable to save the Butid dive variant:', error)
    return variant
  }

  return variant
}

function getButidDiveTarget() {
  let lastTarget = null
  try {
    lastTarget = window.localStorage.getItem(BUTID_TARGET_STORAGE_KEY)
  } catch (error) {
    console.warn('Unable to read the previous Butid dive destination:', error)
  }

  const requestedTarget = new URLSearchParams(window.location.search).get('dive')
  const choices = BUTID_DIVE_TARGETS.filter(target => target !== lastTarget)
  const target = BUTID_DIVE_TARGETS.includes(requestedTarget)
    ? requestedTarget
    : choices[Math.floor(Math.random() * choices.length)]
      || BUTID_DIVE_TARGETS[Math.floor(Math.random() * BUTID_DIVE_TARGETS.length)]

  try {
    window.localStorage.setItem(BUTID_TARGET_STORAGE_KEY, target)
  } catch (error) {
    console.warn('Unable to save the Butid dive destination:', error)
    return target
  }

  return target
}

function WelcomeModal({ onNext }) {
  const [council, setCouncil] = useState('')
  const [councilMenuOpen, setCouncilMenuOpen] = useState(false)
  const [activeCouncilIndex, setActiveCouncilIndex] = useState(0)
  const [nextStarted, setNextStarted] = useState(false)
  const councilPickerRef = useRef(null)
  const councilButtonRef = useRef(null)
  const councilOptionRefs = useRef([])
  const badgeRef = useRef(null)
  const butidWaveRef = useRef(null)
  const butidDiveRef = useRef(null)
  const butidDiveLongRef = useRef(null)
  const diveWrapRef = useRef(null)
  const nextButtonRef = useRef(null)
  const activeDiveRef = useRef(null)
  const pendingDiveRef = useRef(null)
  const nextStartedRef = useRef(false)
  const nextActionCalledRef = useRef(false)
  const diveAnimationRef = useRef(null)
  const diveTimeoutRef = useRef(null)
  const actionTimeoutRef = useRef(null)
  const htmlOverflowRef = useRef(null)
  const selectedCouncilIndex = COUNCILS.findIndex(item => item.name === council)

  const restoreHtmlOverflow = useCallback(() => {
    if (htmlOverflowRef.current === null) return
    document.documentElement.style.overflow = htmlOverflowRef.current
    htmlOverflowRef.current = null
  }, [])

  useEffect(() => {
    const resetBadge = () => {
      window.clearTimeout(diveTimeoutRef.current)
      window.clearTimeout(actionTimeoutRef.current)
      diveAnimationRef.current?.cancel()
      diveAnimationRef.current = null
      pendingDiveRef.current = null
      activeDiveRef.current = null
      nextStartedRef.current = false
      nextActionCalledRef.current = false
      setNextStarted(false)
      restoreHtmlOverflow()

      const wave = butidWaveRef.current
      if (wave) {
        wave.muted = true
        wave.classList.remove('is-fading')
        wave.style.removeProperty('opacity')
        try {
          wave.play()?.catch(error => console.error('Unable to resume Butid wave:', error))
        } catch (error) {
          console.error('Unable to resume Butid wave:', error)
        }
      }
      for (const dive of [butidDiveRef.current, butidDiveLongRef.current]) {
        if (!dive) continue
        dive.pause()
        if (dive.readyState > 0) dive.currentTime = 0
        dive.muted = true
        dive.playbackRate = 1
        dive.style.opacity = '0'
        dive.style.removeProperty('transform')
      }
      diveWrapRef.current?.style.removeProperty('transform')
    }

    window.addEventListener('pageshow', resetBadge)
    return () => {
      window.removeEventListener('pageshow', resetBadge)
      window.clearTimeout(diveTimeoutRef.current)
      window.clearTimeout(actionTimeoutRef.current)
      diveAnimationRef.current?.cancel()
      pendingDiveRef.current = null
      restoreHtmlOverflow()
    }
  }, [restoreHtmlOverflow])

  useEffect(() => {
    if (councilMenuOpen) councilOptionRefs.current[activeCouncilIndex]?.focus()
  }, [councilMenuOpen, activeCouncilIndex])

  useEffect(() => {
    if (!councilMenuOpen) return
    const closeOnOutsideClick = event => {
      if (!councilPickerRef.current?.contains(event.target)) setCouncilMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [councilMenuOpen])

  const openCouncilMenu = () => {
    setActiveCouncilIndex(Math.max(selectedCouncilIndex, 0))
    setCouncilMenuOpen(true)
  }

  const chooseCouncil = name => {
    setCouncil(name)
    setCouncilMenuOpen(false)
    councilButtonRef.current?.focus()
  }

  const handleCouncilKeyDown = event => {
    if (event.key === 'Escape') {
      event.preventDefault()
      setCouncilMenuOpen(false)
      councilButtonRef.current?.focus()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveCouncilIndex(index => (index + 1) % COUNCILS.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveCouncilIndex(index => (index - 1 + COUNCILS.length) % COUNCILS.length)
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActiveCouncilIndex(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActiveCouncilIndex(COUNCILS.length - 1)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      chooseCouncil(COUNCILS[activeCouncilIndex].name)
    } else {
      return
    }
  }

  const finishNextAction = () => {
    if (!nextStartedRef.current || nextActionCalledRef.current) return
    nextActionCalledRef.current = true
    window.clearTimeout(diveTimeoutRef.current)
    window.clearTimeout(actionTimeoutRef.current)

    const wave = butidWaveRef.current
    for (const dive of [butidDiveRef.current, butidDiveLongRef.current]) {
      if (!dive) continue
      dive.pause()
      dive.style.opacity = '0'
    }
    pendingDiveRef.current = null
    wave?.classList.add('is-fading')
    restoreHtmlOverflow()
    console.log("Butid dive finished -> Next")
    onNext(council)
  }

  const handleDivePlaying = event => {
    const dive = event.currentTarget
    const pending = pendingDiveRef.current
    if (
      !nextStartedRef.current
      || nextActionCalledRef.current
      || dive !== activeDiveRef.current
      || !pending
    ) return

    try {
      dive.playbackRate = pending.speed
    } catch (error) {
      console.error('Unable to set the Butid dive playback rate:', error)
      finishNextAction()
      return
    }

    dive.style.opacity = '1'
    butidWaveRef.current?.classList.add('is-fading')

    try {
      if (pending.target === 'ribbon') {
        diveAnimationRef.current = pending.wrapper.animate([
          { transform: pending.from },
          { transform: pending.to },
        ], {
          duration: 800 / pending.speed,
          easing: 'cubic-bezier(.45,0,.2,1)',
          fill: 'forwards',
        })
        return
      }

      const flip = pending.flip ? ' scaleX(-1)' : ''
      const atStart = `translateY(0px)${flip}`
      const atGoal = `translateY(${pending.dy}px)${flip}`
      diveAnimationRef.current = dive.animate([
        { transform: atStart, offset: 0 },
        { transform: atStart, offset: 0.25, easing: 'cubic-bezier(.5,0,.75,.4)' },
        { transform: atGoal, offset: 0.6 },
        { transform: atGoal, offset: 1 },
      ], {
        duration: (dive.duration * 1000 || 4667) / pending.speed,
        fill: 'forwards',
      })

      if (pending.target === 'away') {
        actionTimeoutRef.current = window.setTimeout(
          finishNextAction,
          3300 / pending.speed,
        )
      }
    } catch (error) {
      console.error('Unable to animate the Butid dive:', error)
      finishNextAction()
    }
  }

  const handleDiveEnded = event => {
    const pending = pendingDiveRef.current
    if (
      event.currentTarget === activeDiveRef.current
      && (pending?.target === 'ribbon' || pending?.target === 'button')
    ) finishNextAction()
  }

  const handleDiveError = event => {
    if (!nextStartedRef.current || event.currentTarget !== activeDiveRef.current) return
    console.error(`Unable to load the Butid ${event.currentTarget.id} video.`)
    finishNextAction()
  }

  const handleDiveMetadata = (event, expectedWidth, expectedHeight) => {
    const { videoWidth, videoHeight } = event.currentTarget
    if (videoWidth !== expectedWidth || videoHeight !== expectedHeight) {
      console.warn(
        `Expected ${event.currentTarget.id} to be ${expectedWidth}x${expectedHeight}; loaded ${videoWidth}x${videoHeight}.`,
      )
    }
  }

  const handleNextClick = () => {
    if (!council || nextStartedRef.current) return
    nextStartedRef.current = true
    setNextStarted(true)

    const wave = butidWaveRef.current
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      wave?.classList.add('is-fading')
      actionTimeoutRef.current = window.setTimeout(() => {
        finishNextAction()
      }, 300)
      return
    }

    const badge = badgeRef.current
    const target = getButidDiveTarget()
    const dive = target === 'ribbon' ? butidDiveRef.current : butidDiveLongRef.current
    if (!wave || !dive || !badge) {
      console.error('Unable to locate the Butid badge videos for the dive.')
      finishNextAction()
      return
    }

    const speed = 1.4 + Math.random() * 0.3
    let flip
    let pending

    if (target === 'ribbon') {
      const diveWrap = diveWrapRef.current
      if (!diveWrap) {
        console.error('Unable to locate the Butid ribbon-dive wrapper.')
        finishNextAction()
        return
      }

      const variant = getButidDiveVariant()
      flip = variant.flip
      const flipTransform = flip ? 'scaleX(-1)' : 'none'
      const badgeWidth = badge.getBoundingClientRect().width
      pending = {
        target,
        speed,
        flip,
        wrapper: diveWrap,
        from: flipTransform,
        to: `translateX(${badgeWidth * variant.shiftX / 100}px) rotate(${variant.tilt}deg) scale(${variant.size}) scaleX(${flip ? -1 : 1})`,
      }
      diveWrap.style.transform = flipTransform
    } else {
      flip = Math.random() < 0.5
      const button = nextButtonRef.current
      if (target === 'button' && !button) {
        console.error('Unable to locate the Next button for the Butid dive.')
        finishNextAction()
        return
      }

      dive.style.transform = flip ? 'scaleX(-1)' : 'none'
      const rect = dive.getBoundingClientRect()
      const exitY = rect.top + rect.height * (767 / 856)
      const goal = target === 'button'
        ? button.getBoundingClientRect().top + 4
        : window.innerHeight + 60
      pending = { target, speed, flip, dy: goal - exitY }
      htmlOverflowRef.current = document.documentElement.style.overflow
      document.documentElement.style.overflow = 'hidden'
    }

    activeDiveRef.current = dive
    pendingDiveRef.current = pending
    dive.style.opacity = '0'
    diveTimeoutRef.current = window.setTimeout(finishNextAction, 5500 / speed)

    try {
      dive.currentTime = 0
      dive.playbackRate = speed
      dive.play()?.catch(error => {
        console.error('Unable to play the Butid dive video:', error)
        finishNextAction()
      })
    } catch (error) {
      console.error('Unable to play the Butid dive video:', error)
      finishNextAction()
    }
  }

  return (
    <div className="modal-overlay">
      <div className="modal welcome-modal">
        <div className="badge" ref={badgeRef}>
          <img className="badge-back" src={badgeBack} alt="" />
          <video
            ref={butidWaveRef}
            id="butidWave"
            src={withAssetVersion(butidWaveSrc, 2)}
            poster={butidStill}
            autoPlay
            loop
            muted
            playsInline
            aria-label="Butid the RCY mascot waving"
          />
          <div className="dive-wrap" ref={diveWrapRef}>
            <video
              ref={butidDiveRef}
              id="butidDive"
              src={withAssetVersion(butidDiveSrc, 2)}
              muted
              playsInline
              preload="auto"
              aria-hidden="true"
              onLoadedMetadata={event => handleDiveMetadata(event, 1040, 710)}
              onPlaying={handleDivePlaying}
              onEnded={handleDiveEnded}
              onError={handleDiveError}
            />
          </div>
          <video
            ref={butidDiveLongRef}
            id="butidDiveLong"
            src={withAssetVersion(butidDiveLongSrc, 1)}
            muted
            playsInline
            preload="auto"
            aria-hidden="true"
            onLoadedMetadata={event => handleDiveMetadata(event, 1040, 856)}
            onPlaying={handleDivePlaying}
            onEnded={handleDiveEnded}
            onError={handleDiveError}
          />
          <img className="badge-ribbon" src={badgeRibbon} alt="" />
        </div>
        <h2 className="welcome-title">Welcome Advisers, Delegates and Observers!</h2>
        <p className="welcome-sub" id="council-label">Choose your council</p>
        <div className="council-picker" ref={councilPickerRef}>
          <button
            ref={councilButtonRef}
            className="council-select"
            type="button"
            role="combobox"
            aria-label="Select your council"
            aria-haspopup="listbox"
            aria-expanded={councilMenuOpen}
            aria-controls="council-options"
            onClick={() => councilMenuOpen ? setCouncilMenuOpen(false) : openCouncilMenu()}
            onKeyDown={event => {
              if (!councilMenuOpen && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
                event.preventDefault()
                openCouncilMenu()
              }
            }}
          >
            <span className={council ? '' : 'council-placeholder'}>
              {council || 'Select your council'}
            </span>
            <svg className={`council-chevron ${councilMenuOpen ? 'is-open' : ''}`} aria-hidden="true" viewBox="0 0 24 24" fill="none">
              <path d="m7 10 5 5 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {councilMenuOpen && (
            <div className="council-options" id="council-options" role="listbox" aria-labelledby="council-label">
              {COUNCILS.map((item, index) => (
                <div
                  key={item.code}
                  ref={element => { councilOptionRefs.current[index] = element }}
                  className={`council-option ${council === item.name ? 'is-selected' : ''}`}
                  role="option"
                  aria-selected={council === item.name}
                  tabIndex={activeCouncilIndex === index ? 0 : -1}
                  onFocus={() => setActiveCouncilIndex(index)}
                  onKeyDown={handleCouncilKeyDown}
                  onClick={() => chooseCouncil(item.name)}
                >
                  <span>{item.name}</span>
                  {council === item.name && (
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
                      <path d="m5 12 4 4L19 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        <button
          ref={nextButtonRef}
          className="btn green tnc-next-btn"
          disabled={!council || nextStarted}
          onClick={handleNextClick}
        >
          Next
        </button>
      </div>
    </div>
  )
}

function TermsModal({ onAccept }) {
  const [agreed, setAgreed] = useState(false)
  const [dontShow, setDontShow] = useState(false)
  return (
    <div className="modal-overlay">
      <div className="modal tnc-modal">
        <h2 className="tnc-title">Terms &amp; Conditions and Data Privacy Notice</h2>
        <div className="tnc-body">
          <p><strong>1. Acceptance of Terms</strong><br />
          Welcome to the official media documentation page for the 2nd Council Youth Assembly (the "Event"). This page is operated and managed by Red Cross Youth Sorsogon Chapter ("we," "us," or "our").<br /><br />
          By accessing this webpage, uploading, submitting, or allowing your photographs and digital media to be captured, stored, and processed through this platform, you acknowledge that you have read, understood, and expressly agree to be bound by these Terms and Conditions, as well as the provisions of the Philippine Data Privacy Act of 2012 (Republic Act No. 10173).</p>

          <p><strong>2. Purpose and Scope of Data Collection</strong><br />
          The primary purpose of this platform is the collection, management, processing, and storage of photographic and digital media assets captured during the Event. This media is used strictly for official documentation, institutional archiving, historical records, post-event reporting, and future promotional, educational, or informational activities of Red Cross Youth Sorsogon Chapter across its official social media channels, print publications, and university-affiliated platforms.</p>

          <p><strong>3. Express Consent under the Data Privacy Act of 2012 (R.A. 10173)</strong><br />
          In compliance with the requirements of the Data Privacy Act of 2012, your participation in the Event and use of this webpage constitutes explicit and voluntary consent for Red Cross Youth Sorsogon Chapter to:<br />
          Capture, process, and publish digital images, videos, and audio recordings featuring your likeness, face, and event participation.<br />
          Store such data in secure digital or physical databases maintained by the organization.<br />
          Retain the processed media files for as long as necessary to fulfill the institutional, historical, and archival mandate of the organization, after which files will be securely disposed of in accordance with legal standards.</p>

          <p><strong>4. Data Security and Safeguards</strong><br />
          We implement reasonable and appropriate organizational, physical, and technical security measures intended to safeguard your personal data and digital media against unauthorized access, accidental loss, destruction, alteration, or unlawful disclosure.</p>

          <p><strong>5. Rights of the Data Subject</strong><br />
          As a data subject under Philippine law, you retain specific rights regarding your personal information and media assets. You have the right to:<br />
          <em>Be Informed:</em> Request information regarding whether your digital media is being processed and the specific scope of its utilization.<br />
          <em>Object / Withdraw Consent:</em> Request that your image or media assets not be utilized for public promotional materials or future publications.<br />
          <em>Erasure or Blocking:</em> Formally request the removal, deletion, or blocking of specific photographs or media assets featuring your distinct likeness from our active databases or official public platforms.</p>

          <p><strong>6. Intellectual Property Rights</strong><br />
          All photographs, video recordings, graphics, and digital media assets produced and captured by Red Cross Youth Sorsogon Chapter during the Event remain the exclusive intellectual property of Red Cross Youth Sorsogon Chapter.<br /><br />
          Participants are granted a non-exclusive, non-transferable, revocable license to download and share their personal images strictly for private, non-commercial, and social media use, provided that appropriate credit is attributed to Red Cross Youth Sorsogon Chapter. Alteration, commercial distribution, or unauthorized monetization of these media assets is strictly prohibited.</p>

          <p><strong>7. Limitation of Liability</strong><br />
          While Red Cross Youth Sorsogon Chapter employs strict operational standards to ensure the appropriate use of official media, the organization, its officers, and Sorsogon State University shall not be held liable for any unauthorized third-party downloading, reproduction, modification, distribution, or misuse of media assets once they have been published on public social media platforms, public websites, or external networks beyond our direct control.</p>
        </div>
        <div className="tnc-footer">
          <label className="tnc-check-label">
            <input
              type="checkbox"
              checked={agreed}
              onChange={e => setAgreed(e.target.checked)}
            />
            <span>I accept the Terms and Conditions</span>
          </label>
          <label className="tnc-check-label tnc-dontshow">
            <input
              type="checkbox"
              checked={dontShow}
              onChange={e => setDontShow(e.target.checked)}
            />
            <span>Don't show this again</span>
          </label>
          <button
            className="btn green tnc-next-btn"
            disabled={!agreed}
            onClick={() => onAccept(dontShow)}
          >
            Next
          </button>
        </div>
      </div>
    </div>
  )
}

function TutorialModal({ onFinish, stepIndex, onStepChange }) {
  const steps = TUTORIAL_STEPS
  const step = steps[stepIndex]
  const isLastStep = stepIndex === steps.length - 1

  return (
    <div className="modal-overlay tutorial-overlay">
      <div className="modal tutorial-modal" role="dialog" aria-modal="true" aria-labelledby="tutorial-title">
        <span className="tutorial-step-count">Button {stepIndex + 1} of {steps.length}</span>
        <h2 id="tutorial-title" className="tutorial-title">{step.title}</h2>
        <p className="tutorial-copy">{step.description}</p>
        <div className="tutorial-progress" aria-hidden="true">
          {steps.map((item, index) => (
            <span key={item.title} className={index === stepIndex ? 'is-current' : ''} />
          ))}
        </div>
        <div className="tutorial-actions">
          <button type="button" className="tutorial-skip" onClick={onFinish}>Skip</button>
          <div className="tutorial-navigation">
            {stepIndex > 0 && (
              <button
                type="button"
                className="btn orange"
                onClick={() => onStepChange(index => index - 1)}
              >
                Back
              </button>
            )}
            <button
              type="button"
              className="btn green"
              onClick={() => (isLastStep ? onFinish() : onStepChange(index => index + 1))}
            >
              {isLastStep ? "Let's take a photo!" : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function Icon({ name }) {
  const paths = {
    camera: <><path d="M14 4h-4l-1.5 2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3.5L14 4Z" /><circle cx="12" cy="12.5" r="3.5" /></>,
    flash: <path d="M13 2 4.5 13h6l-.8 9L19.5 10h-6L13 2Z" />,
    flip: <><path d="M4 7h12l-3-3" /><path d="m16 7-3 3" /><path d="M20 17H8l3 3" /><path d="m8 17 3-3" /></>,
    timer: <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 1.5M9 2h6M12 5V2m5.5 3.5 1.5-1.5" /></>,
    ratio: <><path d="M4 8V5a1 1 0 0 1 1-1h4M20 8V5a1 1 0 0 0-1-1h-4M4 16v3a1 1 0 0 0 1 1h4M20 16v3a1 1 0 0 1-1 1h-4M8 12h8" /><path d="m10 10-2 2 2 2m4-4 2 2-2 2" /></>,
    grid: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18m6-18v18M3 9h18M3 15h18" /></>,
    template: <><rect x="3" y="3" width="18" height="18" rx="3" /><rect x="7" y="7" width="10" height="10" rx="1.5" /></>,
    'template-off': <><rect x="3" y="3" width="18" height="18" rx="3" /><rect x="7" y="7" width="10" height="10" rx="1.5" /><line x1="4" y1="4" x2="20" y2="20" /></>,
    settings: <><path d="M4 6h16M4 12h16M4 18h16" /><circle cx="8" cy="6" r="2" /><circle cx="16" cy="12" r="2" /><circle cx="10" cy="18" r="2" /></>,
    retake: <><path d="M3 11a9 9 0 0 1 15.4-6.4L21 7" /><path d="M21 3v4h-4" /><path d="M21 13a9 9 0 0 1-15.4 6.4L3 17" /><path d="M3 21v-4h4" /></>,
    save: <><path d="M12 3v11" /><path d="m7 9 5 5 5-5" /><path d="M5 19h14" /></>,
  }

  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === 'template' || name === 'template-off' ? 2 : 1.8} strokeLinecap="round" strokeLinejoin="round">
      {paths[name]}
    </svg>
  )
}

function PhotoGallery({
  photos,
  loading,
  message,
  selectedIndex,
  onSelect,
  onNavigate,
  onClose,
  onSave,
  onDownload,
  onShare,
  onDelete,
  onClear,
  savingPhotoId,
  confirmAction,
  onCancelConfirm,
  onConfirm,
  reducedMotion,
}) {
  const touchStartXRef = useRef(null)
  const [danceVideoFailed, setDanceVideoFailed] = useState(false)
  const selectedPhoto = selectedIndex === null ? null : photos[selectedIndex]
  const canSharePhoto = canSharePhotoFile(selectedPhoto)

  useEffect(() => {
    const handleKeyDown = event => {
      if (event.key === 'Escape') {
        if (selectedIndex !== null) onSelect(null)
        else onClose()
      } else if (selectedIndex !== null && event.key === 'ArrowLeft') {
        onNavigate(1)
      } else if (selectedIndex !== null && event.key === 'ArrowRight') {
        onNavigate(-1)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, onNavigate, onSelect, selectedIndex])

  const handleTouchStart = event => {
    touchStartXRef.current = event.touches[0]?.clientX ?? null
  }

  const handleTouchEnd = event => {
    const startX = touchStartXRef.current
    const endX = event.changedTouches[0]?.clientX
    touchStartXRef.current = null
    if (startX === null || endX === undefined) return
    const distance = startX - endX
    if (Math.abs(distance) >= 45) onNavigate(distance > 0 ? 1 : -1)
  }

  return (
    <div className="gallery-screen" role="dialog" aria-modal="true" aria-label="Photo gallery">
      <header className="gallery-header">
        {selectedPhoto
          ? (
            <button type="button" className="gallery-header-button" onClick={() => onSelect(null)} aria-label="Back to gallery">
              ←
            </button>
          )
          : <span className="gallery-header-spacer" aria-hidden="true" />}
        <h1>{selectedPhoto ? 'Photo' : 'Your photos'}</h1>
        <button type="button" className="gallery-header-button" onClick={onClose} aria-label="Close gallery">
          ×
        </button>
      </header>

      {selectedPhoto
        ? (
          <main className="gallery-detail">
            <div
              className="gallery-viewer"
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
            >
              {selectedIndex < photos.length - 1 && (
                <button
                  type="button"
                  className="gallery-arrow gallery-arrow-previous"
                  onClick={() => onNavigate(1)}
                  aria-label="Next older photo"
                >
                  ‹
                </button>
              )}
              <img src={selectedPhoto.objectUrl} alt="Saved photo" />
              {selectedIndex > 0 && (
                <button
                  type="button"
                  className="gallery-arrow gallery-arrow-next"
                  onClick={() => onNavigate(-1)}
                  aria-label="Previous newer photo"
                >
                  ›
                </button>
              )}
            </div>
            <div className="gallery-photo-meta">
              <span>{new Date(selectedPhoto.createdAt).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}</span>
              <span className={`gallery-save-badge ${selectedPhoto.savedToDrive ? 'is-saved' : ''}`}>
                {selectedPhoto.savedToDrive ? 'Saved ✓' : 'Not saved'}
              </span>
              {selectedPhoto.driveUrl && (
                <a href={selectedPhoto.driveUrl} target="_blank" rel="noreferrer">Open in Drive</a>
              )}
            </div>
            <div className="gallery-actions">
              {!selectedPhoto.savedToDrive && (
                <button
                  type="button"
                  onClick={() => onSave(selectedPhoto)}
                  disabled={savingPhotoId === selectedPhoto.id}
                >
                  {savingPhotoId === selectedPhoto.id ? 'Saving…' : 'Save to Drive'}
                </button>
              )}
              <button type="button" onClick={() => onDownload(selectedPhoto)}>Download</button>
              {canSharePhoto && <button type="button" onClick={() => onShare(selectedPhoto)}>Share</button>}
              <button type="button" className="gallery-delete-button" onClick={() => onDelete(selectedPhoto)}>
                Delete
              </button>
            </div>
          </main>
        )
        : (
          <main className="gallery-grid-area">
            {loading
              ? <p className="gallery-empty-message">Loading photos…</p>
              : photos.length === 0
                ? (
                  <div className="gallery-empty-state">
                    {reducedMotion || danceVideoFailed
                      ? <img src={butidStill} alt="" className="gallery-empty-dance" />
                      : (
                        <video
                          src={butidDanceSrc}
                          className="gallery-empty-dance"
                          autoPlay
                          loop
                          muted
                          playsInline
                          aria-hidden="true"
                          onError={() => setDanceVideoFailed(true)}
                        />
                      )}
                    <p>No photos yet, go take one!</p>
                  </div>
                )
                : (
                  <div className="gallery-grid">
                    {photos.map((photo, index) => (
                      <button
                        type="button"
                        className="gallery-tile"
                        key={photo.id}
                        data-photo-id={photo.id}
                        onClick={() => onSelect(index)}
                        aria-label={`Open photo, ${photo.savedToDrive ? 'Saved' : 'Not saved'}`}
                      >
                        <span className="gallery-tile-image">
                          <img src={photo.objectUrl} alt="" />
                          <span className={`gallery-save-badge ${photo.savedToDrive ? 'is-saved' : ''}`}>
                            {photo.savedToDrive ? 'Saved ✓' : 'Not saved'}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
          </main>
        )}

      {message && <div className="gallery-notice" role="status">{message}</div>}
      <footer className="gallery-footer">
        {!selectedPhoto && (
          <button type="button" className="gallery-clear-button" onClick={onClear} disabled={photos.length === 0}>
            Clear all photos
          </button>
        )}
      </footer>

      {confirmAction && (
        <div className="gallery-confirm-backdrop">
          <div className="gallery-confirm" role="alertdialog" aria-modal="true" aria-labelledby="gallery-confirm-title">
            <h2 id="gallery-confirm-title">
              {confirmAction.type === 'clear' ? 'Clear all photos?' : 'Delete this photo?'}
            </h2>
            <p>
              {confirmAction.type === 'delete' && confirmAction.savedToDrive
                ? 'This photo is saved to Google Drive. Deleting it here only removes its local gallery copy; it will remain in Drive.'
                : confirmAction.type === 'clear' && photos.some(photo => photo.savedToDrive)
                  ? 'This clears photos from this device only. Photos already saved to Google Drive will remain there.'
                  : 'This cannot be undone.'}
            </p>
            <div className="gallery-confirm-actions">
              <button type="button" onClick={onCancelConfirm}>Cancel</button>
              <button type="button" className="gallery-delete-button" onClick={onConfirm}>
                {confirmAction.type === 'clear' ? 'Clear all' : 'Delete photo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function getBackgroundPositionOffset(availableSpace, position) {
  if (position === 'center') return availableSpace / 2
  if (position === 'right' || position === 'bottom') return availableSpace
  if (position === 'left' || position === 'top') return 0
  if (position.endsWith('%')) return availableSpace * Number.parseFloat(position) / 100
  if (position.endsWith('px')) return Number.parseFloat(position)
  return 0
}

function getRenderedBackgroundRect(containerRect, backgroundSize = 'cover', backgroundPosition = '50% 0%') {
  let scale
  if (backgroundSize === 'contain') {
    scale = Math.min(
      containerRect.width / CAMERA_TEMPLATE_SIZE,
      containerRect.height / CAMERA_TEMPLATE_SIZE,
    )
  } else {
    scale = Math.max(
      containerRect.width / CAMERA_TEMPLATE_SIZE,
      containerRect.height / CAMERA_TEMPLATE_SIZE,
    )
  }
  const width = CAMERA_TEMPLATE_SIZE * scale
  const height = CAMERA_TEMPLATE_SIZE * scale
  const position = backgroundPosition.trim().split(/\s+/)
  const xPosition = position[0] || '50%'
  const yPosition = position[1] || '50%'
  const left = containerRect.left
    + getBackgroundPositionOffset(containerRect.width - width, xPosition)
  const top = containerRect.top
    + getBackgroundPositionOffset(containerRect.height - height, yPosition)

  return { left, top, width, height }
}

function getCameraBackgroundRect() {
  const app = document.querySelector('.app')
  if (!app) {
    return getRenderedBackgroundRect({
      left: 0,
      top: 0,
      width: window.innerWidth,
      height: window.innerHeight,
    })
  }
  const rect = app.getBoundingClientRect()
  const style = window.getComputedStyle(app)
  return getRenderedBackgroundRect(rect, style.backgroundSize, style.backgroundPosition)
}

function getCameraLogoNoGoRect() {
  if (!SHOW_LOGOS_ON_CAMERA) return null
  const background = getCameraBackgroundRect()
  return {
    left: background.left + background.width * 0.4,
    right: background.left + background.width * 0.6,
    top: background.top,
    bottom: background.top + background.height * CAMERA_LOGO_BLOCK_RATIO,
  }
}

function readBoothViewportSize() {
  const app = document.querySelector('.app')
  const topBar = document.querySelector('.top-bar')
  const cameraTools = document.querySelector('.camera-tools')
  const bottomControls = document.querySelector('.booth-bottom-controls')
  const appRect = app?.getBoundingClientRect()
  const topBarRect = topBar?.getBoundingClientRect()
  const toolsRect = cameraTools?.getBoundingClientRect()
  const controlsRect = bottomControls?.getBoundingClientRect()
  const safeAreaBottom = Number.parseFloat(
    window.getComputedStyle(document.documentElement)
      .getPropertyValue('--booth-safe-area-bottom'),
  ) || 0
  const containerRect = {
    left: appRect?.left ?? 0,
    top: appRect?.top ?? 0,
    width: appRect?.width || window.innerWidth,
    height: appRect?.height || window.innerHeight,
  }
  const appStyle = app ? window.getComputedStyle(app) : null

  return {
    width: window.innerWidth,
    height: window.innerHeight,
    containerRect,
    safeAreaBottom,
    topBarBottom: topBarRect?.bottom ?? 56,
    cameraToolsBottom: toolsRect?.bottom ?? topBarRect?.bottom ?? 56,
    bottomControlsTop: controlsRect?.top
      ?? window.innerHeight - 92 - safeAreaBottom,
    backgroundRect: getRenderedBackgroundRect(
      containerRect,
      appStyle?.backgroundSize ?? 'cover',
      appStyle?.backgroundPosition ?? '50% 0%',
    ),
  }
}

function getBoothLayoutMetrics(viewportSize, mediaAspect, showLogos, cameraScreen, photoRatio) {
  const backgroundRect = viewportSize.backgroundRect || getRenderedBackgroundRect({
    left: 0,
    top: 0,
    width: viewportSize.width,
    height: viewportSize.height,
  })
  const logoBottom = showLogos
    ? backgroundRect.top + backgroundRect.height * CAMERA_LOGO_BLOCK_RATIO
    : 0
  const safeTop = Math.max(
    showLogos ? logoBottom + 12 : 0,
    viewportSize.cameraToolsBottom + 12,
  )
  const safeStageTop = Math.ceil(Math.max(safeTop, viewportSize.topBarBottom + 12))
  const maxMediaHeight = Math.max(
    0,
    viewportSize.bottomControlsTop - 16 - safeStageTop,
  )
  const targetAspect = mediaAspect > 0 ? mediaAspect : 1
  const appWidth = viewportSize.containerRect?.width || viewportSize.width
  const appHeight = viewportSize.containerRect?.height || viewportSize.height
  if (cameraScreen) {
    const headerBottom = Math.max(
      appHeight * 0.12,
      viewportSize.cameraToolsBottom + 12,
    )
    const footerTop = appHeight - headerBottom
    const optionButtonSize = Math.min(60, Math.max(44, viewportSize.width * 0.125))
    const optionLabelSize = Math.min(13, viewportSize.width * 0.03)
    const optionGroupHeight = optionButtonSize + 5 + optionLabelSize * 1.2 + 4
    const shutterSize = Math.min(84, Math.max(58, viewportSize.width * 0.175))
    const shutterCenter = appHeight * 0.857
    const optionsCenter = Math.min(
      appHeight * 0.746,
      shutterCenter - shutterSize / 2 - optionGroupHeight / 2 - 8,
    )
    const availablePreviewHeight = Math.max(0, footerTop - headerBottom)
    const ratio = PHOTO_RATIOS.find(option => option.value === photoRatio)?.ratio
      ?? PHOTO_RATIOS[0].ratio
    const portraitRatio = ratio < 1
    const previewWidth = Math.min(
      appWidth,
      (portraitRatio ? appHeight : availablePreviewHeight) * ratio,
    )
    const previewHeight = previewWidth / ratio
    const previewLeft = (appWidth - previewWidth) / 2
    const previewTopOffset = photoRatio === 'three-four'
      ? Math.min(16, Math.max(0, (appHeight - previewHeight) / 2 * 0.25))
      : 0
    const previewTop = portraitRatio
      ? (appHeight - previewHeight) / 2 - previewTopOffset
      : headerBottom + (availablePreviewHeight - previewHeight) / 2
    return {
      topSpacerMinHeight: 0,
      mediaBoxStyle: {
        left: `${previewLeft}px`,
        top: `${previewTop}px`,
        width: `${previewWidth}px`,
        height: `${previewHeight}px`,
        borderRadius: `${previewWidth < appWidth - 0.5 ? 8 : 4}px`,
      },
      cameraControlsStyle: { '--camera-options-center': `${optionsCenter}px` },
    }
  }
  const photographerSideClearance = 8 + BUTID_MAX_PHOTOGRAPHER_WIDTH * 0.4
  const maxPhotographerSafeWidth = Math.max(
    0,
    viewportSize.width - photographerSideClearance * 2,
  )

  const mediaWidth = Math.min(
    viewportSize.width * (viewportSize.width <= 560 ? 0.88 : 0.84),
    620,
    maxMediaHeight * targetAspect,
    maxPhotographerSafeWidth,
  )

  return {
    topSpacerMinHeight: Math.max(12, safeStageTop - viewportSize.topBarBottom),
    mediaBoxStyle: {
      width: `${mediaWidth}px`,
      height: `${mediaWidth / targetAspect}px`,
    },
  }
}

function BoothLayout({
  cameraTools,
  mediaBoxRef,
  mediaBoxStyle,
  topSpacerMinHeight,
  resultScreen,
  mediaContent,
  bottomControls,
  statusContent,
  overlays,
  cameraScreen,
  tutorialScreen,
  photoRatio,
  cameraControlsStyle,
}) {
  return (
    <div
      className={`app${cameraScreen ? ' is-camera-screen' : ''}${resultScreen ? ' is-result-screen' : ''}${tutorialScreen ? ' is-tutorial-screen' : ''}`}
      data-show-logo={SHOW_LOGO}
      data-camera-ratio={photoRatio}
      style={{ '--template-image': `url("${cameraTemplate}")` }}
    >
      {overlays}
      <header className="top-bar">
        <h1 className="sr-only">Camera ni Butid</h1>
        {cameraTools}
      </header>
      <main className="booth-main">
        <div
          className="camera-top-spacer"
          style={{ minHeight: `${topSpacerMinHeight}px` }}
          aria-hidden="true"
        />
        <div ref={mediaBoxRef} className="camera-stage" style={mediaBoxStyle}>
          {mediaContent}
        </div>
        <div className="camera-bottom-spacer" aria-hidden="true" />
      </main>
      <div className="booth-bottom-controls" style={cameraControlsStyle}>{bottomControls}</div>
      {statusContent}
    </div>
  )
}

export default function App() {
  const videoRef   = useRef(null)
  const restartCameraAfterSaluteRef = useRef(null)
  const canvasRef  = useRef(null)
  const finalPhotoCanvasRef = useRef(null)
  const streamRef  = useRef(null)
  const cameraStageRef = useRef(null)
  const actionVideoRef = useRef(null)
  const spinVideoRef = useRef(null)
  const jumpVideoRef = useRef(null)
  const saluteVideoRef = useRef(null)
  const actionImageRef = useRef(null)
  const spinImageRef = useRef(null)
  const actionUseWebpRef = useRef(false)
  const webpPreloadsRef = useRef([])
  const butidPeekRefs = useRef([])
  const peekTimerRef = useRef(null)
  const peekFadeTimeoutRef = useRef(null)
  const countdownFrameRef = useRef(null)
  const videoFrameRef = useRef(null)
  const videoCheckFrameRef = useRef(null)
  const actionFadeTimeoutRef = useRef(null)
  const actionFallbackTimeoutRef = useRef(null)
  const photographerReadyTimeoutRef = useRef(null)
  const photographerIdleTimeoutRef = useRef(null)
  const actionHandoffTimeoutRef = useRef(null)
  const peekHandoffTimeoutRef = useRef(null)
  const actionStartFrameRef = useRef(null)
  const countdownStartRef = useRef(0)
  const countdownDurationRef = useRef(0)
  const countdownDisplayedRef = useRef(null)
  const photographerStartDelayRef = useRef(0)
  const photographerStartTimeRef = useRef(0)
  const photographerTimerRef = useRef(0)
  const photographerAnimationStartedAtRef = useRef(null)
  const photographerStartedRef = useRef(false)
  const photographerPositionedRef = useRef(false)
  const photographerFlashDeadlineRef = useRef(null)
  const pendingPhotographerStartRef = useRef(null)
  const actionModeRef = useRef(null)
  const actionPlacementRef = useRef(null)
  const peekHandoffRef = useRef(null)
  const spinStartReportedRef = useRef(false)
  const lastActionSpotRef = useRef(undefined)
  const captureTriggeredRef = useRef(false)
  const captureNowRef = useRef(() => {})
  const photoLoopCaptureResolverRef = useRef(null)
  const photoLoopActionsRef = useRef(null)
  const photoLoopPlaybackRef = useRef(false)
  const photoLoopStartedRef = useRef(false)
  const activePeekRef = useRef(null)
  const peekPausedRef = useRef(true)
  const stopPeekRef = useRef(() => {})
  const pausePeekRef = useRef(() => {})
  const resumePeekRef = useRef(() => {})
  const lastPeekSpotRef = useRef(null)
  const lastPeekSideRef = useRef(null)
  const lastPointUpAreaRef = useRef(null)
  const saluteVisibleRef = useRef(false)
  const saluteTimeoutRef = useRef(null)
  const saluteFadeTimeoutRef = useRef(null)
  const savingDanceVideoRef = useRef(null)
  const savingStillTimeoutRef = useRef(null)
  const savingOverlayTimeoutRef = useRef(null)
  const saveFlowRef = useRef(null)
  const sharedDeviceCleanupTimeoutRef = useRef(null)
  const thumbnailObjectUrlRef = useRef(null)
  const galleryObjectUrlsRef = useRef(new Set())
  const pendingObjectUrlRevokesRef = useRef(new Set())
  const galleryRequestRef = useRef(0)
  const galleryDataRevisionRef = useRef(0)
  const latestGalleryPhotoIdRef = useRef(null)
  const lastGalleryPhotoIdRef = useRef(null)
  const galleryPhotoWriteRef = useRef(Promise.resolve(null))

  const alreadySkipped = useRef(localStorage.getItem(TNC_SKIP_KEY) === '1')
  const tutorialAlreadySeen = useRef(localStorage.getItem(TUTORIAL_SEEN_KEY) === '1')
  // 'welcome' → 'tnc' → 'tutorial' → 'done'
  const [step, setStep]           = useState('welcome')
  const [tutorialStepIndex, setTutorialStepIndex] = useState(0)
  const [council, setCouncil]     = useState('')
  const [phase, setPhase]         = useState('camera')
  const [facingMode, setFacingMode] = useState('environment')
  const [previewSrc, setPreviewSrc] = useState(null)
  const [galleryThumbnailUrl, setGalleryThumbnailUrl] = useState(null)
  const [status, setStatus]       = useState('')
  const [driveUrl, setDriveUrl]   = useState(null)
  const [confirm, setConfirm]     = useState(null)
  const [flashSupported, setFlashSupported] = useState(false)
  const [flashEnabled, setFlashEnabled] = useState(false)
  const [useTemplate, setUseTemplate] = useState(getStoredTemplatePreference)
  const [photoProcessing, setPhotoProcessing] = useState(false)
  const [photoRatio, setPhotoRatio] = useState(() => (
    getStoredPhotoRatio()
  ))
  const [timerSeconds, setTimerSeconds] = useState(getStoredTimerPreference)
  const [showPhotoGrid, setShowPhotoGrid] = useState(false)
  const [cameraToolsVisible, setCameraToolsVisible] = useState(false)
  const [countdownValue, setCountdownValue] = useState(null)
  const [countdownActive, setCountdownActive] = useState(false)
  const [galleryOpen, setGalleryOpen] = useState(false)
  const [galleryPhotos, setGalleryPhotos] = useState([])
  const [galleryLoading, setGalleryLoading] = useState(false)
  const [galleryMessage, setGalleryMessage] = useState('')
  const [selectedGalleryIndex, setSelectedGalleryIndex] = useState(null)
  const [gallerySavingPhotoId, setGallerySavingPhotoId] = useState(null)
  const [galleryConfirmAction, setGalleryConfirmAction] = useState(null)
  const [saluteVisible, setSaluteVisible] = useState(false)
  const [saluteFading, setSaluteFading] = useState(false)
  const [saluteVideoFailed, setSaluteVideoFailed] = useState(false)
  const [savingOverlayVisible, setSavingOverlayVisible] = useState(false)
  const [savingOverlayFading, setSavingOverlayFading] = useState(false)
  const [savingStillTaking, setSavingStillTaking] = useState(false)
  const [savingDanceFailed, setSavingDanceFailed] = useState(false)
  const [dancePreloadRequested, setDancePreloadRequested] = useState(false)
  const [cameraSize, setCameraSize] = useState(null)
  const [viewportSize, setViewportSize] = useState(readBoothViewportSize)
  const [reducedMotion, setReducedMotion] = useState(() => (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ))
  const testMode = new URLSearchParams(window.location.search).get('test')
  const isPointUpTest = testMode === 'pointup'
  const isPhotographerTest = testMode === 'photo'
  const isPhotoLoopTest = testMode === 'photo-loop'
  const isJumpTest = testMode === 'jump'
  const isSaluteTest = testMode === 'salute'

  const pendingStreamRef = useRef(null)
  const selectedPhotoRatio = PHOTO_RATIOS.find(option => option.value === photoRatio)
  const selectedRatioLabel = selectedPhotoRatio?.label
  const cameraCrop = cameraSize
    ? getCropRect(cameraSize.width, cameraSize.height, selectedPhotoRatio.ratio)
    : null
  const cameraAspectValue = cameraCrop
    ? cameraCrop.width / cameraCrop.height
    : selectedPhotoRatio.ratio
  const cameraScreen = phase === 'camera' && (step === 'done' || step === 'tutorial')
  const resultScreen = phase !== 'camera' && step === 'done'
  const fullScreenPreview = cameraScreen || resultScreen

  useEffect(() => {
    if (cameraScreen) void preloadTemplateFrames()
  }, [cameraScreen])

  const boothLayoutMetrics = getBoothLayoutMetrics(
    viewportSize,
    cameraAspectValue,
    SHOW_LOGOS_ON_CAMERA,
    fullScreenPreview,
    photoRatio,
  )

  const revokeObjectUrlAfterRender = useCallback(url => {
    pendingObjectUrlRevokesRef.current.add(url)
    window.requestAnimationFrame(() => {
      URL.revokeObjectURL(url)
      pendingObjectUrlRevokesRef.current.delete(url)
    })
  }, [])

  const setGalleryThumbnailFromBlob = useCallback(blob => {
    const previousUrl = thumbnailObjectUrlRef.current
    const nextUrl = blob ? URL.createObjectURL(blob) : null
    thumbnailObjectUrlRef.current = nextUrl
    setGalleryThumbnailUrl(nextUrl)
    if (previousUrl) revokeObjectUrlAfterRender(previousUrl)
  }, [revokeObjectUrlAfterRender])

  const revokeGalleryObjectUrls = useCallback(() => {
    galleryObjectUrlsRef.current.forEach(url => URL.revokeObjectURL(url))
    galleryObjectUrlsRef.current.clear()
  }, [])

  const refreshLatestGalleryThumbnail = useCallback(async () => {
    const photos = await listGalleryPhotos()
    const latestPhoto = photos[0] ?? null
    latestGalleryPhotoIdRef.current = latestPhoto?.id ?? null
    setGalleryThumbnailFromBlob(latestPhoto?.blob ?? null)
  }, [setGalleryThumbnailFromBlob])

  useEffect(() => {
    let active = true
    const revision = galleryDataRevisionRef.current
    listGalleryPhotos().then(photos => {
      if (!active || revision !== galleryDataRevisionRef.current) return
      const latestPhoto = photos[0] ?? null
      latestGalleryPhotoIdRef.current = latestPhoto?.id ?? null
      if (latestPhoto) setGalleryThumbnailFromBlob(latestPhoto.blob)
    }).catch(error => {
      console.warn('Unable to load the latest photo gallery thumbnail:', error)
    })
    return () => { active = false }
  }, [setGalleryThumbnailFromBlob])

  useEffect(() => {
    if (galleryOpen) return undefined
    const frame = window.requestAnimationFrame(revokeGalleryObjectUrls)
    return () => window.cancelAnimationFrame(frame)
  }, [galleryOpen, revokeGalleryObjectUrls])

  useEffect(() => {
    if (!dancePreloadRequested) return
    const video = savingDanceVideoRef.current
    if (!video) return
    video.preload = 'auto'
    video.load()
  }, [dancePreloadRequested])

  useLayoutEffect(() => {
    let frame = null
    const updateViewportSize = () => {
      if (frame !== null) window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(() => {
        frame = null
        setViewportSize(readBoothViewportSize())
      })
    }
    updateViewportSize()
    window.addEventListener('resize', updateViewportSize)
    window.addEventListener('orientationchange', updateViewportSize)

    const resizeObserver = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(updateViewportSize)
    ;[
      document.querySelector('.app'),
      document.querySelector('.top-bar'),
      document.querySelector('.camera-tools'),
      document.querySelector('.booth-bottom-controls'),
    ].filter(Boolean).forEach(element => resizeObserver?.observe(element))

    return () => {
      window.removeEventListener('resize', updateViewportSize)
      window.removeEventListener('orientationchange', updateViewportSize)
      if (frame !== null) window.cancelAnimationFrame(frame)
      resizeObserver?.disconnect()
    }
  }, [photoRatio, phase, step])

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateReducedMotion = event => setReducedMotion(event.matches)
    mediaQuery.addEventListener('change', updateReducedMotion)
    return () => mediaQuery.removeEventListener('change', updateReducedMotion)
  }, [])

  useEffect(() => {
    if (step !== 'done') return undefined

    const actionVideo = actionVideoRef.current
    const spinVideo = spinVideoRef.current
    const jumpVideo = jumpVideoRef.current
    actionUseWebpRef.current = !actionVideo?.canPlayType('video/webm; codecs="vp9"')
    const photographerSource = `${butidPhotographerSrc}?v=1`
    const spinSource = `${butidHappySpinSrc}?v=1`
    if (actionUseWebpRef.current) {
      webpPreloadsRef.current = preloadButidWebps()
    }
    if (actionVideo) {
      actionVideo.dataset.butidActionSource = photographerSource
      actionVideo.src = photographerSource
      actionVideo.load()
    }
    if (!actionUseWebpRef.current) {
      if (spinVideo) {
        spinVideo.dataset.butidActionSource = spinSource
        spinVideo.src = spinSource
        spinVideo.load()
      }
    }
    if (jumpVideo) {
      const playableJumpSource = withPlayableButidFallback(butidJumpSrc, 1)
      jumpVideo.dataset.butidActionSource = playableJumpSource
      jumpVideo.src = playableJumpSource
      jumpVideo.load()
    }

    return () => {
      webpPreloadsRef.current.forEach(image => image.removeAttribute('src'))
      webpPreloadsRef.current = []
      actionUseWebpRef.current = false
      actionVideo?.pause()
      actionVideo?.removeAttribute('src')
      if (actionVideo) {
        delete actionVideo.dataset.butidActionSource
        actionVideo.load()
      }
      spinVideo?.pause()
      spinVideo?.removeAttribute('src')
      if (spinVideo) {
        delete spinVideo.dataset.butidActionSource
        spinVideo.load()
      }
      jumpVideo?.pause()
      jumpVideo?.removeAttribute('src')
      if (jumpVideo) {
        delete jumpVideo.dataset.butidActionSource
        jumpVideo.load()
      }
    }
  }, [step])

  useEffect(() => {
    const stage = cameraStageRef.current
    const videos = butidPeekRefs.current.filter(Boolean)
    if (
      step !== 'done'
      || phase !== 'camera'
      || saluteVisible
      || (reducedMotion && !isPointUpTest)
      || videos.length !== 2
      || !stage
    ) {
      stopPeekRef.current()
      return undefined
    }

    peekPausedRef.current = false
    let mounted = true
    let activeIndex = 0
    let preparedPeek = null
    const spots = [
      { name: 'left', side: 'left', source: butidPeekLeftSrc },
      { name: 'right', side: 'right', source: butidPeekRightSrc },
      { name: 'top', side: 'top', source: butidPeekRightSrc },
    ]
    const isCameraScreen = stage.closest('.app')?.classList.contains('is-camera-screen') ?? false
    const pointUpSpot = { name: 'pointUp', side: 'pointUp', source: butidPointUpSrc }
    let nextIsPointUp = true

    const hidePeeks = () => {
      videos.forEach(video => {
        if (video === peekHandoffRef.current?.video) return
        video.pause()
        video.style.opacity = '0'
        video.classList.remove('is-point-up', 'is-point-up-exiting')
        video.style.setProperty('--butid-peek-scale', '1')
      })
      activePeekRef.current = null
    }

    const schedulePeek = delay => {
      window.clearTimeout(peekTimerRef.current)
      if (mounted && !peekPausedRef.current) {
        peekTimerRef.current = window.setTimeout(playPeek, delay)
      }
    }

    const scheduleAfterPeek = () => {
      schedulePeek(500 + Math.random() * 1500)
    }

    const stopPeek = () => {
      peekPausedRef.current = true
      window.clearTimeout(peekTimerRef.current)
      window.clearTimeout(peekFadeTimeoutRef.current)
      peekFadeTimeoutRef.current = null
      hidePeeks()
    }
    stopPeekRef.current = stopPeek
    const pausePeeks = (fade = true) => {
      if (peekPausedRef.current) return
      peekPausedRef.current = true
      window.clearTimeout(peekTimerRef.current)
      videos.forEach(video => {
        video.style.opacity = '0'
        video.classList.remove('is-point-up', 'is-point-up-exiting')
        video.style.setProperty('--butid-peek-scale', '1')
        if (fade && !video.paused) video.classList.add('is-point-up-exiting')
        else video.pause()
      })
      const finishPause = () => {
        videos.forEach(video => {
          video.pause()
          video.style.opacity = '0'
          video.classList.remove('is-point-up', 'is-point-up-exiting')
          video.style.setProperty('--butid-peek-scale', '1')
        })
        activePeekRef.current = null
      }
      if (fade) {
        window.clearTimeout(peekFadeTimeoutRef.current)
        peekFadeTimeoutRef.current = window.setTimeout(() => {
          peekFadeTimeoutRef.current = null
          finishPause()
        }, 200)
      } else {
        finishPause()
      }
    }
    const resumePeeks = () => {
      if (!mounted || phase !== 'camera' || step !== 'done') return
      window.clearTimeout(peekFadeTimeoutRef.current)
      peekFadeTimeoutRef.current = null
      hidePeeks()
      peekPausedRef.current = false
      schedulePeek(0)
    }
    pausePeekRef.current = pausePeeks
    resumePeekRef.current = resumePeeks

    const chooseSpots = (excludeSpot, excludeSide) => {
      let availableSpots = spots.filter(spot => spot.name !== excludeSpot)
      if (availableSpots.length > 1) {
        const differentSide = availableSpots.filter(spot => spot.side !== excludeSide)
        if (differentSide.length > 0) availableSpots = differentSide
      }
      for (let index = availableSpots.length - 1; index > 0; index -= 1) {
        const randomIndex = Math.floor(Math.random() * (index + 1))
        const spot = availableSpots[index]
        availableSpots[index] = availableSpots[randomIndex]
        availableSpots[randomIndex] = spot
      }
      return availableSpots
    }

    const setPeekSource = (video, spot) => {
      const source = withPlayableButidFallback(spot.source, 1)
      if (video.dataset.butidPeekSource !== source) {
        video.dataset.butidPeekSource = source
        video.src = source
      }
    }

    const getPeekPosition = (spot, width, height) => {
      const cameraRect = stage.getBoundingClientRect()
      const topBarRect = document.querySelector('.top-bar')?.getBoundingClientRect()
      const middleRect = {
        left: cameraRect.left + cameraRect.width * 0.4,
        right: cameraRect.right - cameraRect.width * 0.4,
        top: cameraRect.top + cameraRect.height * 0.4,
        bottom: cameraRect.bottom - cameraRect.height * 0.4,
      }
      const controlRects = [...document.querySelectorAll(
        '.camera-tools, .camera-tools button, .capture-control-wrap, .capture-control-button, .capture-control-value, .shutter-row, .shutter-button',
      )].map(element => element.getBoundingClientRect())
      const logoRect = getCameraLogoNoGoRect()
      if (logoRect) controlRects.push(logoRect)
      const bottomControlsTop = Math.min(
        ...[...document.querySelectorAll(
          '.capture-control-wrap, .capture-control-button, .capture-control-value, .shutter-row, .shutter-button',
        )].map(element => element.getBoundingClientRect().top),
        window.innerHeight,
      )
      const overlapsControl = (left, top) => controlRects.some(rect => (
        left < rect.right + 8
        && left + width > rect.left - 8
        && top < rect.bottom + 8
        && top + height > rect.top - 8
      ))

      for (let attempt = 0; attempt < 40; attempt += 1) {
        let left
        let top
        if (spot.name === 'left' || spot.name === 'right') {
          left = spot.name === 'left' ? 0 : window.innerWidth - width
          const minTop = Math.max(
            0,
            isCameraScreen ? (topBarRect?.bottom || 0) + 8 : cameraRect.top,
          )
          const maxTop = Math.min(
            cameraRect.bottom - height,
            bottomControlsTop - height - 8,
            window.innerHeight - height,
          )
          if (maxTop < minTop) return null
          top = minTop + Math.random() * (maxTop - minTop)
        } else {
          const minLeft = 0
          const maxLeft = window.innerWidth - width
          const minTop = Math.max(
            (topBarRect?.bottom || 0) + 12,
            (logoRect?.bottom ?? 0) + 8,
          )
          const maxTop = Math.min(
            bottomControlsTop - height - 8,
            window.innerHeight - height,
          )
          if (maxLeft < minLeft || maxTop < minTop) return null
          left = minLeft + Math.random() * (maxLeft - minLeft)
          top = minTop + Math.random() * (maxTop - minTop)
        }

        const overlapsMiddle = (
          left < middleRect.right
          && left + width > middleRect.left
          && top < middleRect.bottom
          && top + height > middleRect.top
        )
        if (!overlapsControl(left, top) && (!isCameraScreen || !overlapsMiddle)) {
          return { left, top }
        }
      }

      return null
    }

    const getPointUpPosition = (width, height, rotation) => {
      const cameraRect = stage.getBoundingClientRect()
      const controlRects = [...document.querySelectorAll(
        'button, label, .capture-control-value, .status, .camera-tools, .shutter-row',
      )].map(element => element.getBoundingClientRect())
      const logoRect = getCameraLogoNoGoRect()
      if (logoRect) controlRects.push(logoRect)
      const middleRect = {
        left: cameraRect.left + cameraRect.width * 0.4,
        right: cameraRect.right - cameraRect.width * 0.4,
        top: cameraRect.top + cameraRect.height * 0.4,
        bottom: cameraRect.bottom - cameraRect.height * 0.4,
      }
      const radians = Math.abs(rotation) * Math.PI / 180
      const rotatedWidth = Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians))
      const rotatedHeight = Math.abs(height * Math.cos(radians)) + Math.abs(width * Math.sin(radians))
      const intersects = (a, b) => (
        a.left < b.right
        && a.right > b.left
        && a.top < b.bottom
        && a.bottom > b.top
      )
      const candidates = [
        { area: 'camera-nw', centerX: cameraRect.left + cameraRect.width * 0.08, centerY: cameraRect.top + cameraRect.height * 0.08 },
        { area: 'camera-ne', centerX: cameraRect.right - cameraRect.width * 0.08, centerY: cameraRect.top + cameraRect.height * 0.08 },
        { area: 'camera-sw', centerX: cameraRect.left + cameraRect.width * 0.08, centerY: cameraRect.bottom - cameraRect.height * 0.08 },
        { area: 'camera-se', centerX: cameraRect.right - cameraRect.width * 0.08, centerY: cameraRect.bottom - cameraRect.height * 0.08 },
        { area: 'camera-left-upper', centerX: cameraRect.left + width * 0.2, centerY: cameraRect.top + cameraRect.height * 0.2 },
        { area: 'camera-left-lower', centerX: cameraRect.left + width * 0.2, centerY: cameraRect.bottom - cameraRect.height * 0.2 },
        { area: 'camera-right-upper', centerX: cameraRect.right - width * 0.2, centerY: cameraRect.top + cameraRect.height * 0.2 },
        { area: 'camera-right-lower', centerX: cameraRect.right - width * 0.2, centerY: cameraRect.bottom - cameraRect.height * 0.2 },
      ]

      for (let row = 0; row < 4; row += 1) {
        for (let column = 0; column < 4; column += 1) {
          candidates.push({
            area: `free-${column}-${row}`,
            centerX: (column + 0.5) * window.innerWidth / 4,
            centerY: (row + 0.5) * window.innerHeight / 4,
          })
        }
      }

      for (let index = candidates.length - 1; index > 0; index -= 1) {
        const randomIndex = Math.floor(Math.random() * (index + 1))
        const candidate = candidates[index]
        candidates[index] = candidates[randomIndex]
        candidates[randomIndex] = candidate
      }

      for (const candidate of candidates) {
        if (candidate.area === lastPointUpAreaRef.current) continue
        const left = candidate.centerX - width / 2
        const top = candidate.centerY - height / 2
        const visualRect = {
          left: candidate.centerX - rotatedWidth / 2,
          right: candidate.centerX + rotatedWidth / 2,
          top: candidate.centerY - rotatedHeight / 2,
          bottom: candidate.centerY + rotatedHeight / 2,
        }
        const withinViewport = (
          visualRect.left >= 8
          && visualRect.top >= 8
          && visualRect.right <= window.innerWidth - 8
          && visualRect.bottom <= window.innerHeight - 8
        )
        const overlapsControl = controlRects.some(rect => intersects(visualRect, {
          left: rect.left - 8,
          right: rect.right + 8,
          top: rect.top - 8,
          bottom: rect.bottom + 8,
        }))
        if (
          withinViewport
          && !overlapsControl
          && !intersects(visualRect, middleRect)
        ) return { left, top, area: candidate.area }
      }
      return null
    }

    const playPeek = () => {
      if (!mounted || peekPausedRef.current) return
      const videoIndex = preparedPeek?.index ?? activeIndex
      const video = videos[videoIndex]
      activeIndex = 1 - videoIndex
      const otherVideo = videos[activeIndex]
      const spotChoices = nextIsPointUp
        ? [pointUpSpot]
        : chooseSpots(lastPeekSpotRef.current, lastPeekSideRef.current)
      preparedPeek = null
      otherVideo.pause()
      otherVideo.style.opacity = '0'
      video.pause()
      video.style.opacity = '0'
      const landscapeScale = getLandscapeAnimationScale(stage.getBoundingClientRect())
      const sizeFactor = (0.9 + Math.random() * 0.2) * landscapeScale
      let selectedSpot = null
      let position = null
      let width = 0
      let height = 0
      let rotation = 0
      let flip = 1
      for (const candidate of spotChoices) {
        const isPointUp = candidate.name === 'pointUp'
        const isTop = candidate.name === 'top'
        const candidateWidth = isPointUp
          ? 160 * (718 / 844) * sizeFactor
          : (isTop ? 150 : 150 * (662 / 678)) * sizeFactor
        const candidateHeight = isPointUp
          ? 160 * sizeFactor
          : (isTop ? 150 * (714 / 718) : 150) * sizeFactor
        const candidateRotation = isPointUp ? -8 + Math.random() * 16 : 0
        let candidatePosition = isPointUp
          ? getPointUpPosition(candidateWidth, candidateHeight, candidateRotation)
          : getPeekPosition(candidate, candidateWidth, candidateHeight)
        if (!candidatePosition && isPointUp) {
          const cameraRect = stage.getBoundingClientRect()
          const pointUpRadians = Math.abs(candidateRotation) * Math.PI / 180
          const rotatedWidth = Math.abs(candidateWidth * Math.cos(pointUpRadians))
            + Math.abs(candidateHeight * Math.sin(pointUpRadians))
          const rotatedHeight = Math.abs(candidateHeight * Math.cos(pointUpRadians))
            + Math.abs(candidateWidth * Math.sin(pointUpRadians))
          const fallbackControls = [...document.querySelectorAll(
            'button, label, .capture-control-value, .status, .camera-tools, .shutter-row',
          )].map(element => element.getBoundingClientRect())
          const fallbackLogoRect = getCameraLogoNoGoRect()
          if (fallbackLogoRect) fallbackControls.push(fallbackLogoRect)
          const corners = [
            { area: 'camera-nw', centerX: cameraRect.left + candidateWidth / 2, centerY: cameraRect.top + candidateHeight / 2 },
            { area: 'camera-ne', centerX: cameraRect.right - candidateWidth / 2, centerY: cameraRect.top + candidateHeight / 2 },
            { area: 'camera-sw', centerX: cameraRect.left + candidateWidth / 2, centerY: cameraRect.bottom - candidateHeight / 2 },
            { area: 'camera-se', centerX: cameraRect.right - candidateWidth / 2, centerY: cameraRect.bottom - candidateHeight / 2 },
          ]
          const middleRect = {
            left: cameraRect.left + cameraRect.width * 0.4,
            right: cameraRect.right - cameraRect.width * 0.4,
            top: cameraRect.top + cameraRect.height * 0.4,
            bottom: cameraRect.bottom - cameraRect.height * 0.4,
          }
          const getCornerRect = corner => ({
            left: corner.centerX - rotatedWidth / 2,
            right: corner.centerX + rotatedWidth / 2,
            top: corner.centerY - rotatedHeight / 2,
            bottom: corner.centerY + rotatedHeight / 2,
          })
          const safeCorners = corners.filter(corner => {
            const rect = getCornerRect(corner)
            const insideViewport = (
              rect.left >= 8
              && rect.right <= window.innerWidth - 8
              && rect.top >= 8
              && rect.bottom <= window.innerHeight - 8
            )
            const overlapsProtectedArea = fallbackControls.some(control => (
              rect.left < control.right + 8
              && rect.right > control.left - 8
              && rect.top < control.bottom + 8
              && rect.bottom > control.top - 8
            ))
            const middleOverlap = (
              rect.left < middleRect.right
              && rect.right > middleRect.left
              && rect.top < middleRect.bottom
              && rect.bottom > middleRect.top
            )
            return insideViewport
              && !overlapsProtectedArea
              && (!isCameraScreen || !middleOverlap)
          })
          const score = corner => {
            const rect = getCornerRect(corner)
            const overlapWidth = Math.max(0, Math.min(rect.right, cameraRect.right) - Math.max(rect.left, cameraRect.left))
            const overlapHeight = Math.max(0, Math.min(rect.bottom, cameraRect.bottom) - Math.max(rect.top, cameraRect.top))
            const intersectsMiddle = (
              rect.left < middleRect.right
              && rect.right > middleRect.left
              && rect.top < middleRect.bottom
              && rect.bottom > middleRect.top
            )
            const controlOverlap = fallbackControls.some(control => (
              rect.left < control.right + 8
              && rect.right > control.left - 8
              && rect.top < control.bottom + 8
              && rect.bottom > control.top - 8
            ))
            return (intersectsMiddle ? 1e12 : 0) + (controlOverlap ? 1e9 : 0) + overlapWidth * overlapHeight
          }
          const usableCorners = safeCorners.filter(corner => corner.area !== lastPointUpAreaRef.current)
          const availableCorners = usableCorners.length ? usableCorners : safeCorners
          if (availableCorners.length) {
            const bestScore = Math.min(...availableCorners.map(score))
            const bestCorners = availableCorners.filter(corner => score(corner) === bestScore)
            const fallback = bestCorners[Math.floor(Math.random() * bestCorners.length)]
            candidatePosition = {
              left: fallback.centerX - candidateWidth / 2,
              top: fallback.centerY - candidateHeight / 2,
              area: fallback.area,
              fallback: true,
            }
          }
        }
        if (!candidatePosition) continue
        selectedSpot = candidate
        position = candidatePosition
        width = candidateWidth
        height = candidateHeight
        rotation = candidateRotation
        flip = isPointUp && Math.random() < 0.5 ? -1 : 1
        break
      }

      if (!selectedSpot || !position) {
        schedulePeek(1000)
        return
      }

      const spot = selectedSpot.name
      nextIsPointUp = spot !== 'pointUp'
      lastPeekSpotRef.current = spot
      lastPeekSideRef.current = selectedSpot.side
      if (spot === 'pointUp') lastPointUpAreaRef.current = position.area
      console.log('Idle animation chosen:', spot === 'pointUp' ? 'pointUp' : `peek ${spot}`)
      activePeekRef.current = { spot, video }
      video.classList.toggle('is-point-up', spot === 'pointUp')
      video.classList.remove('is-point-up-exiting')
      video.style.setProperty('--butid-peek-rotation', `${rotation}deg`)
      video.style.setProperty('--butid-peek-flip', flip)
      video.style.setProperty('--butid-peek-scale', spot === 'pointUp' ? '0.6' : '1')
      video.style.left = selectedSpot.name === 'right' ? 'auto' : `${position.left}px`
      video.style.right = 'auto'
      if (selectedSpot.name === 'right') video.style.right = '0px'
      video.style.top = `${position.top}px`
      video.style.bottom = 'auto'
      video.style.width = `${width}px`
      video.style.height = `${height}px`
      setPeekSource(video, selectedSpot)

      const playbackRate = spot === 'pointUp'
        ? 0.95 + Math.random() * 0.25
        : 0.95 + Math.random() * 0.3
      activePeekRef.current = { spot, video, playbackRate }
      video.playbackRate = playbackRate
      const nextSpot = chooseSpots(spot, selectedSpot.side)[0]
      setPeekSource(otherVideo, nextSpot)
      preparedPeek = { spot: nextSpot, index: activeIndex }

      try {
        video.currentTime = 0
        video.play()?.catch(error => {
          if (activePeekRef.current?.video !== video || peekPausedRef.current) return
          console.error(`Unable to play ${getButidVideoName(video)}:`, error)
          hidePeeks()
          schedulePeek(1000)
        })
      } catch (error) {
        console.error(`Unable to start ${getButidVideoName(video)}:`, error)
        hidePeeks()
        schedulePeek(1000)
      }
    }

    const handlePlaying = event => {
      const video = event.currentTarget
      if (video === peekHandoffRef.current?.video) return
      if (
        !mounted
        || peekPausedRef.current
        || activePeekRef.current?.video !== video
      ) {
        video.pause()
        video.style.opacity = '0'
        return
      }
      video.playbackRate = activePeekRef.current.playbackRate || video.playbackRate
      video.style.opacity = '1'
      if (activePeekRef.current.spot === 'pointUp') {
        video.style.setProperty('--butid-peek-scale', '1')
      }
    }

    const handleTimeUpdate = event => {
      const video = event.currentTarget
      if (
        activePeekRef.current?.video === video
        && activePeekRef.current.spot === 'pointUp'
        && video.duration > 0
        && video.duration - video.currentTime <= 0.4
        && !video.classList.contains('is-point-up-exiting')
      ) {
        video.classList.add('is-point-up-exiting')
        video.style.opacity = '0'
        video.style.setProperty('--butid-peek-scale', '0.6')
      }
    }

    const handleEnded = event => {
      const video = event.currentTarget
      if (
        peekPausedRef.current
        || activePeekRef.current?.video !== video
      ) return
      video.style.opacity = '0'
      video.classList.remove('is-point-up', 'is-point-up-exiting')
      video.style.setProperty('--butid-peek-scale', '1')
      activePeekRef.current = null
      scheduleAfterPeek()
    }

    const handleError = event => {
      const video = event.currentTarget
      if (peekPausedRef.current || activePeekRef.current?.video !== video) return
      console.error(`Unable to load ${getButidVideoName(video)}:`, video.error)
      hidePeeks()
      schedulePeek(1000)
    }

    videos.forEach(video => {
      video.addEventListener('playing', handlePlaying)
      video.addEventListener('timeupdate', handleTimeUpdate)
      video.addEventListener('ended', handleEnded)
      video.addEventListener('error', handleError)
    })
    let repositionFrame = null
    const repositionActivePeek = () => {
      if (peekPausedRef.current || !activePeekRef.current) return
      pausePeeks(false)
      if (repositionFrame !== null) window.cancelAnimationFrame(repositionFrame)
      repositionFrame = window.requestAnimationFrame(() => {
        repositionFrame = null
        resumePeeks()
      })
    }
    window.addEventListener('resize', repositionActivePeek)
    window.addEventListener('orientationchange', repositionActivePeek)
    schedulePeek(isPointUpTest ? 0 : 1500)

    return () => {
      mounted = false
      window.removeEventListener('resize', repositionActivePeek)
      window.removeEventListener('orientationchange', repositionActivePeek)
      if (repositionFrame !== null) window.cancelAnimationFrame(repositionFrame)
      stopPeek()
      videos.forEach(video => {
        video.removeEventListener('playing', handlePlaying)
        video.removeEventListener('timeupdate', handleTimeUpdate)
        video.removeEventListener('ended', handleEnded)
        video.removeEventListener('error', handleError)
      })
      if (stopPeekRef.current === stopPeek) stopPeekRef.current = () => {}
      if (pausePeekRef.current === pausePeeks) pausePeekRef.current = () => {}
      if (resumePeekRef.current === resumePeeks) resumePeekRef.current = () => {}
    }
  }, [phase, step, reducedMotion, isPointUpTest, saluteVisible])

  const stopVideoFrameChecks = useCallback(() => {
    const video = actionVideoRef.current
    if (videoFrameRef.current !== null && video?.cancelVideoFrameCallback) {
      video.cancelVideoFrameCallback(videoFrameRef.current)
    }
    if (videoCheckFrameRef.current !== null) {
      window.cancelAnimationFrame(videoCheckFrameRef.current)
    }
    videoFrameRef.current = null
    videoCheckFrameRef.current = null
  }, [])

  const fadePeekHandoff = useCallback(() => {
    const handoff = peekHandoffRef.current
    if (!handoff) return
    handoff.video.style.opacity = '0'
    window.clearTimeout(peekHandoffTimeoutRef.current)
    peekHandoffTimeoutRef.current = window.setTimeout(() => {
      handoff.video.pause()
      if (peekHandoffRef.current === handoff) peekHandoffRef.current = null
      peekHandoffTimeoutRef.current = null
    }, 200)
  }, [])

  const hideActionVideo = useCallback(() => {
    const videos = [
      actionVideoRef.current,
      spinVideoRef.current,
      jumpVideoRef.current,
      actionImageRef.current,
      spinImageRef.current,
    ].filter(Boolean)
    stopVideoFrameChecks()
    window.clearTimeout(actionFadeTimeoutRef.current)
    window.clearTimeout(actionFallbackTimeoutRef.current)
    window.clearTimeout(photographerReadyTimeoutRef.current)
    window.clearTimeout(photographerIdleTimeoutRef.current)
    window.clearTimeout(actionHandoffTimeoutRef.current)
    if (actionStartFrameRef.current !== null) {
      window.cancelAnimationFrame(actionStartFrameRef.current)
    }
    actionFadeTimeoutRef.current = null
    actionFallbackTimeoutRef.current = null
    actionHandoffTimeoutRef.current = null
    actionStartFrameRef.current = null
    pendingPhotographerStartRef.current = null
    photographerFlashDeadlineRef.current = null
    photographerPositionedRef.current = false
    actionModeRef.current = null
    fadePeekHandoff()
    videos.forEach(video => {
      if (typeof video.pause === 'function') video.pause()
      if (video.tagName === 'IMG') video.removeAttribute('src')
      video.classList.remove('is-visible', 'is-fading', 'is-handoff', 'is-handoff-fade')
      video.style.opacity = '0'
      if (video === actionVideoRef.current || video === actionImageRef.current) {
        video.style.visibility = 'hidden'
      }
      video.style.removeProperty('--butid-action-rotation')
      video.style.removeProperty('--butid-action-flip')
    })
  }, [fadePeekHandoff, stopVideoFrameChecks])

  const clearCountdown = useCallback((preserveAction = false) => {
    if (countdownFrameRef.current !== null) {
      window.cancelAnimationFrame(countdownFrameRef.current)
    }
    if (actionStartFrameRef.current !== null) {
      window.cancelAnimationFrame(actionStartFrameRef.current)
      actionStartFrameRef.current = null
    }
    countdownFrameRef.current = null
    countdownStartRef.current = 0
    countdownDurationRef.current = 0
    countdownDisplayedRef.current = null
    photographerStartedRef.current = false
    window.clearTimeout(photographerIdleTimeoutRef.current)
    photographerIdleTimeoutRef.current = null
    setCountdownValue(null)
    setCountdownActive(false)
    if (preserveAction) {
      stopVideoFrameChecks()
      window.clearTimeout(actionFallbackTimeoutRef.current)
      actionFallbackTimeoutRef.current = null
    } else {
      hideActionVideo()
      resumePeekRef.current()
    }
  }, [hideActionVideo, stopVideoFrameChecks])

  const positionActionVideo = useCallback((reuseSpot = false, preferredPeek = null) => {
    const stage = cameraStageRef.current
    const action = actionVideoRef.current
    if (!stage || !action) return null
    const isCameraScreen = stage.closest('.app')?.classList.contains('is-camera-screen') ?? false

    const measuredStageRect = stage.getBoundingClientRect()
    const stageRect = measuredStageRect.width > 0 && measuredStageRect.height > 0
      ? measuredStageRect
      : {
          left: window.innerWidth / 2 - 160,
          right: window.innerWidth / 2 + 160,
          top: window.innerHeight / 2 - 160,
          bottom: window.innerHeight / 2 + 160,
          width: 320,
          height: 320,
        }

    if (lastActionSpotRef.current === undefined) {
      try {
        lastActionSpotRef.current = window.sessionStorage.getItem(BUTID_CAPTURE_SPOT_STORAGE_KEY)
      } catch (error) {
        lastActionSpotRef.current = null
        console.warn('Unable to read Butid capture spot preference:', error)
      }
    }

    const previous = actionPlacementRef.current
    const baseSizeFactor = reuseSpot && previous
      ? previous.baseSizeFactor ?? previous.sizeFactor
      : 0.9 + Math.random() * 0.2
    const landscapeScale = getLandscapeAnimationScale(stageRect)
    const sizeFactor = baseSizeFactor * landscapeScale
    const width = BUTID_PHOTOGRAPHER_HEIGHT * sizeFactor * BUTID_PHOTOGRAPHER_ASPECT
    const height = BUTID_PHOTOGRAPHER_HEIGHT * sizeFactor
    const leftSpace = stageRect.left - 8
    const rightSpace = window.innerWidth - stageRect.right - 8
    const needsOverlaySpots = Math.min(leftSpace, rightSpace) < 120
    const rotation = needsOverlaySpots
      ? 0
      : reuseSpot && previous ? previous.rotation : -6 + Math.random() * 12
    const controlRects = [...document.querySelectorAll(
      '.camera-tools, .capture-control-wrap, .capture-control-button, .capture-control-value, .shutter-row, .shutter-button, .preview-actions, .result-done-row, .status',
    )].map(element => element.getBoundingClientRect())
    const logoRect = getCameraLogoNoGoRect()
    if (logoRect) controlRects.push(logoRect)
    const radians = Math.abs(rotation) * Math.PI / 180

    const makeCandidate = (spot, side, requestedLeft, requestedTop, corner = false, fallback = false) => {
      const rotatedWidth = Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians))
      const rotatedHeight = Math.abs(height * Math.cos(radians)) + Math.abs(width * Math.sin(radians))
      const minLeft = 8 - (rotatedWidth - width) / 2
      const maxLeft = window.innerWidth - 8 - width - (rotatedWidth - width) / 2
      const minTop = 8 - (rotatedHeight - height) / 2
      const maxTop = window.innerHeight - 8 - height - (rotatedHeight - height) / 2
      if (maxLeft < minLeft || maxTop < minTop) return null

      const left = Math.min(maxLeft, Math.max(minLeft, requestedLeft))
      const top = Math.min(maxTop, Math.max(minTop, requestedTop))
      const bottom = top + height
      const spinHeight = 270 * sizeFactor
      const safetyHeight = Math.max(spinHeight, 289 * landscapeScale)
      const safetyTop = bottom - safetyHeight
      const centerX = left + width / 2
      const centerY = safetyTop + safetyHeight / 2
      const actualCenterY = top + height / 2
      const actualVisualRect = {
        left: left + width / 2 - rotatedWidth / 2,
        right: left + width / 2 + rotatedWidth / 2,
        top: actualCenterY - rotatedHeight / 2,
        bottom: actualCenterY + rotatedHeight / 2,
      }
      const safetyRotatedWidth = Math.abs(width * Math.cos(radians)) + Math.abs(safetyHeight * Math.sin(radians))
      const safetyRotatedHeight = Math.abs(safetyHeight * Math.cos(radians)) + Math.abs(width * Math.sin(radians))
      const safetyRect = {
        left: centerX - safetyRotatedWidth / 2,
        right: centerX + safetyRotatedWidth / 2,
        top: centerY - safetyRotatedHeight / 2,
        bottom: centerY + safetyRotatedHeight / 2,
      }
      const intersects = (a, b) => (
        a.left < b.right
        && a.right > b.left
        && a.top < b.bottom
        && a.bottom > b.top
      )
      const overlapsControls = controlRects.some(rect => intersects(safetyRect, {
        left: rect.left - 8,
        right: rect.right + 8,
        top: rect.top - 8,
        bottom: rect.bottom + 8,
      }))
      const middleRect = {
        left: stageRect.left + stageRect.width * 0.4,
        right: stageRect.right - stageRect.width * 0.4,
        top: stageRect.top + stageRect.height * 0.4,
        bottom: stageRect.bottom - stageRect.height * 0.4,
      }
      const overlapWidth = Math.max(
        0,
        Math.min(left + width, stageRect.right) - Math.max(left, stageRect.left),
      )
      const middleOverlapWidth = Math.max(
        0,
        Math.min(actualVisualRect.right, middleRect.right)
          - Math.max(actualVisualRect.left, middleRect.left),
      )
      const middleOverlapHeight = Math.max(
        0,
        Math.min(actualVisualRect.bottom, middleRect.bottom)
          - Math.max(actualVisualRect.top, middleRect.top),
      )
      const overlapsMiddle = middleOverlapWidth * middleOverlapHeight
        > rotatedWidth * rotatedHeight * 0.08
      const withinViewport = (
        actualVisualRect.left >= 8
        && actualVisualRect.top >= 8
        && actualVisualRect.right <= window.innerWidth - 8
        && actualVisualRect.bottom <= window.innerHeight - 8
      )

      if (
        !withinViewport
        || overlapsControls
        || overlapsMiddle
      ) return null

      return {
        spot,
        side,
        left,
        top,
        width,
        height,
        centerX: left + width / 2,
        bottom,
        rotation,
        flip: side === 'right' && (reuseSpot && previous
          ? previous.flip === -1
          : Math.random() < 0.5) ? -1 : 1,
        sizeFactor,
        baseSizeFactor,
        landscapeScale,
        corner,
        fallback,
        overlap: overlapWidth,
      }
    }
    const candidates = []
    const lowerCornerTop = stageRect.bottom - height - 16
    const lowerEdgeTop = stageRect.top + stageRect.height * 0.8 - height / 2
    const addCandidate = (spot, side, left, top, position, corner = false, fallback = false) => {
      const candidate = makeCandidate(spot, side, left, top, corner, fallback)
      if (candidate) candidates.push({ ...candidate, position })
    }

    for (const side of ['left', 'right']) {
      const sideSpace = side === 'left' ? leftSpace : rightSpace
      const edgeLeft = side === 'left'
        ? stageRect.left - width * 0.4
        : stageRect.right - width * 0.6

      if (sideSpace < 120) {
        addCandidate(`bottom-${side}`, side, edgeLeft, lowerCornerTop, 'bottom-corner', true)
        addCandidate(`${side}-edge-bottom`, side, edgeLeft, lowerEdgeTop, 'bottom-edge')
      } else if (sideSpace >= width + 8) {
        const outsideLeft = side === 'left'
          ? stageRect.left - width - 8
          : stageRect.right + 8
        for (const [label, fraction] of [['high', 1 / 3], ['middle', 1 / 2], ['low', 2 / 3]]) {
          addCandidate(
            `${side}-beside-${label}`,
            side,
            outsideLeft,
            stageRect.top + stageRect.height * fraction - height / 2,
            'beside',
          )
        }
      } else {
        for (const [label, fraction] of [['upper', 0.2], ['middle', 0.5], ['lower', 0.8]]) {
          addCandidate(
            `${side}-edge-${label}`,
            side,
            edgeLeft,
            stageRect.top + stageRect.height * fraction - height / 2,
            'edge',
          )
        }
      }
    }
    if (landscapeScale < 1) {
      const topControls = [...document.querySelectorAll('.top-bar, .camera-tools')]
        .map(element => element.getBoundingClientRect())
        .filter(rect => rect.height > 0)
      const bottomControls = [...document.querySelectorAll('.shutter-row, .preview-actions, .result-done-row, .status')]
        .map(element => element.getBoundingClientRect())
        .filter(rect => rect.height > 0)
      const safeTop = Math.max(8, ...topControls.map(rect => rect.bottom)) + 8
      const safeBottom = Math.min(
        window.innerHeight - 8,
        ...bottomControls.map(rect => rect.top),
      ) - 8
      const safetyHeight = Math.max(270 * sizeFactor, 289 * landscapeScale) + width * 0.12
      const top = safeTop + safetyHeight - height
      if (top + height <= safeBottom) {
        for (const side of ['left', 'right']) {
          const sideSpace = side === 'left' ? leftSpace : rightSpace
          let left
          if (sideSpace >= width + 8) {
            left = side === 'left'
              ? stageRect.left - width - 8
              : stageRect.right + 8
          } else {
            left = side === 'left'
              ? stageRect.left - width * 0.4
              : stageRect.right - width * 0.6
          }
          addCandidate(`landscape-${side}`, side, left, top, 'landscape-side')
        }
      }
    }
    if (isCameraScreen) {
      const middleTop = stageRect.top + stageRect.height * 0.25
      addCandidate(
        'upper-preview-edge',
        'center',
        stageRect.left + (stageRect.width - width) / 2,
        Math.max(8, middleTop - height - 8),
        'upper-edge',
        true,
      )
    }
    let available = reuseSpot && previous
      ? candidates.filter(candidate => candidate.spot === previous.spot && candidate.position === previous.position)
      : candidates.filter(candidate => candidate.spot !== lastActionSpotRef.current)
    if (available.length === 0 && isCameraScreen) {
      available = candidates.filter(candidate => candidate.spot === 'upper-preview-edge')
    }
    if (available.length === 0) {
      addCandidate('fallback-bottom-left', 'left', stageRect.left - width * 0.4, lowerCornerTop, 'bottom-corner', true, true)
      addCandidate('fallback-bottom-right', 'right', stageRect.right - width * 0.6, lowerCornerTop, 'bottom-corner', true, true)
      available = candidates.filter(candidate => candidate.fallback)
    }
    if (preferredPeek && available.length > 0) {
      const peekCenterX = preferredPeek.rect.left + preferredPeek.rect.width / 2
      const preferredSide = preferredPeek.side === 'top'
        ? peekCenterX < window.innerWidth / 2 ? 'left' : 'right'
        : preferredPeek.side
      const sameSide = available.filter(candidate => candidate.side === preferredSide)
      if (sameSide.length > 0) available = sameSide
      const peekCenterY = preferredPeek.rect.top + preferredPeek.rect.height / 2
      available.sort((a, b) => {
        const distanceA = (a.centerX - peekCenterX) ** 2 + ((a.top + a.height / 2) - peekCenterY) ** 2
        const distanceB = (b.centerX - peekCenterX) ** 2 + ((b.top + b.height / 2) - peekCenterY) ** 2
        return distanceA - distanceB
      })
    }

    if (available.length === 0) {
      console.error('Unable to find an on-screen Butid placement that avoids controls and the logo.')
      return null
    }

    const placement = preferredPeek
      ? available[0]
      : available[Math.floor(Math.random() * available.length)]
    if (!reuseSpot) {
      lastActionSpotRef.current = placement.spot
      try {
        window.sessionStorage.setItem(BUTID_CAPTURE_SPOT_STORAGE_KEY, placement.spot)
      } catch (error) {
        console.warn('Unable to save Butid capture spot preference:', error)
      }
    }

    const actionWidth = placement.width
    const actionHeight = placement.height
    const actionElements = [action, actionImageRef.current].filter(Boolean)
    actionElements.forEach(element => {
      element.style.left = `${placement.left}px`
      element.style.top = `${placement.top}px`
      element.style.right = 'auto'
      element.style.bottom = 'auto'
      element.style.width = `${actionWidth}px`
      element.style.height = `${actionHeight}px`
      element.style.setProperty('--butid-action-rotation', `${placement.rotation}deg`)
      element.style.setProperty('--butid-action-flip', placement.flip)
    })
    const spinHeight = placement.sizeFactor * 270
    const spinWidth = spinHeight * (718 / 1132)
    const spinElements = [spinVideoRef.current, spinImageRef.current].filter(Boolean)
    spinElements.forEach(element => {
      element.style.left = `${placement.centerX - spinWidth / 2}px`
      element.style.top = `${placement.bottom - spinHeight}px`
      element.style.width = `${spinWidth}px`
      element.style.height = `${spinHeight}px`
      element.style.setProperty('--butid-action-rotation', `${placement.rotation}deg`)
      element.style.setProperty('--butid-action-flip', placement.flip)
    })
    actionPlacementRef.current = placement
    if (!reuseSpot) {
      console.log('Butid action chosen spot:', placement.fallback ? 'fallback corner' : placement.spot, {
        left: placement.left,
        top: placement.top,
        width: placement.width,
        height: placement.height,
      })
    }
    return placement
  }, [])

  const positionJumpVideo = useCallback(() => {
    const video = jumpVideoRef.current
    const placement = actionPlacementRef.current
    if (!video || !placement) return null

    const height = 289 * (placement.landscapeScale ?? 1)
    const width = height * (718 / 1212)
    const stage = cameraStageRef.current?.getBoundingClientRect()
    const isCameraScreen = cameraStageRef.current?.closest('.app')?.classList.contains('is-camera-screen') ?? false
    const stageRect = stage && stage.width > 0 && stage.height > 0
      ? stage
      : {
          left: window.innerWidth / 2 - width / 2,
          right: window.innerWidth / 2 + width / 2,
          top: window.innerHeight / 2 - height / 2,
          bottom: window.innerHeight / 2 + height / 2,
          width,
          height,
        }
    const minLeft = 8
    const maxLeft = Math.max(minLeft, window.innerWidth - width - 8)
    const minTop = 8
    const maxTop = Math.max(minTop, window.innerHeight - height - 8)
    const candidates = []
    const addCandidate = (spot, left, top) => {
      const clampedLeft = Math.min(maxLeft, Math.max(minLeft, left))
      const clampedTop = Math.min(maxTop, Math.max(minTop, top))
      if (candidates.some(candidate => candidate.spot === spot)) return
      candidates.push({
        spot,
        left: clampedLeft,
        top: clampedTop,
        right: clampedLeft + width,
        bottom: clampedTop + height,
      })
    }

    addCandidate('photographer spot', placement.centerX - width / 2, placement.bottom - height)
    if (isCameraScreen) {
      const middleTop = stageRect.top + stageRect.height * 0.25
      addCandidate(
        'upper preview edge',
        stageRect.left + (stageRect.width - width) / 2,
        Math.max(8, middleTop - height),
      )
    }
    for (const [spot, left] of [
      ['left of camera', stageRect.left - width - 8],
      ['right of camera', stageRect.right + 8],
    ]) {
      for (const fraction of [0.2, 0.4, 0.6, 0.8]) {
        addCandidate(
          `${spot} (${fraction})`,
          left,
          stageRect.top + stageRect.height * fraction - height / 2,
        )
      }
    }
    addCandidate('upper-left camera corner', stageRect.left + 8, stageRect.top + 8)
    addCandidate('upper-right camera corner', stageRect.right - width - 8, stageRect.top + 8)
    addCandidate('lower-left camera corner', stageRect.left + 8, stageRect.bottom - height + 8)
    addCandidate('lower-right camera corner', stageRect.right - width - 8, stageRect.bottom - height + 8)

    const controls = [...document.querySelectorAll(
      'button, label, .capture-control-value, .status, .camera-tools, .shutter-row, .preview-actions, .result-done-row',
    )].map(element => element.getBoundingClientRect())
      .filter(rect => rect.width > 0 && rect.height > 0)
    const logoRect = getCameraLogoNoGoRect()
    if (logoRect && logoRect.width > 0 && logoRect.height > 0) controls.push(logoRect)
    const overlapArea = (rect, other, padding = 8) => (
      Math.max(0, Math.min(rect.right, other.right + padding) - Math.max(rect.left, other.left - padding))
      * Math.max(0, Math.min(rect.bottom, other.bottom + padding) - Math.max(rect.top, other.top - padding))
    )
    const isInViewport = candidate => (
      candidate.left >= 8
      && candidate.top >= 8
      && candidate.right <= window.innerWidth - 8
      && candidate.bottom <= window.innerHeight - 8
    )
    const middleRect = {
      left: stageRect.left + stageRect.width * 0.25,
      right: stageRect.right - stageRect.width * 0.25,
      top: stageRect.top + stageRect.height * 0.25,
      bottom: stageRect.bottom - stageRect.height * 0.25,
    }
    const intersectsMiddle = candidate => (
      candidate.left < middleRect.right
      && candidate.right > middleRect.left
      && candidate.top < middleRect.bottom
      && candidate.bottom > middleRect.top
    )
    const safeCandidates = candidates.filter(candidate => (
      isInViewport(candidate)
      && (!isCameraScreen || !intersectsMiddle(candidate))
      && controls.every(control => overlapArea(candidate, control) === 0)
    ))
    let chosen
    let fallback = false
    if (safeCandidates.length > 0) {
      const preferred = safeCandidates.find(candidate => candidate.spot === 'photographer spot')
      const available = preferred
        ? [preferred]
        : safeCandidates.filter(candidate => candidate.spot !== 'photographer spot')
      chosen = available[Math.floor(Math.random() * available.length)]
    } else {
      fallback = true
      const corners = candidates.filter(candidate => (
        candidate.spot.includes('camera corner')
        && isInViewport(candidate)
        && (!isCameraScreen || !intersectsMiddle(candidate))
        && controls.every(control => overlapArea(candidate, control) === 0)
      ))
      if (corners.length === 0) {
        return null
      }
      const previewOverlap = candidate => stageRect
        ? overlapArea(candidate, stageRect, 0)
        : 0
      const controlOverlap = candidate => controls.reduce(
        (total, control) => total + overlapArea(candidate, control),
        0,
      )
      chosen = corners.sort((a, b) => (
        previewOverlap(a) - previewOverlap(b)
        || controlOverlap(a) - controlOverlap(b)
      ))[0] || candidates[0]
    }

    video.style.left = `${chosen.left}px`
    video.style.top = `${chosen.top}px`
    video.style.right = 'auto'
    video.style.bottom = 'auto'
    video.style.width = `${width}px`
    video.style.height = `${height}px`
    video.style.setProperty('--butid-action-rotation', '0deg')
    video.style.setProperty('--butid-action-flip', '1')
    console.log('Jump placed:', fallback ? 'fallback corner' : chosen.spot, {
      left: chosen.left,
      top: chosen.top,
      width,
      height,
    })
    return { ...chosen, fallback }
  }, [])

  const fadePhotographerOut = useCallback(() => {
    const video = actionUseWebpRef.current ? actionImageRef.current : actionVideoRef.current
    if (!video) return
    video.classList.add('is-handoff-fade')
    video.style.opacity = '0'
    window.clearTimeout(actionHandoffTimeoutRef.current)
    actionHandoffTimeoutRef.current = window.setTimeout(() => {
      if (typeof video.pause === 'function') video.pause()
      if (video.tagName === 'IMG') video.removeAttribute('src')
      video.classList.remove('is-visible', 'is-handoff', 'is-handoff-fade')
      actionHandoffTimeoutRef.current = null
    }, 200)
  }, [])

  useEffect(() => {
    let frame = null
    const reposition = () => {
      if (frame !== null) window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(() => {
        frame = null
        if (!['photographer', 'spin', 'jump'].includes(actionModeRef.current)) return
        const placement = positionActionVideo(true) || positionActionVideo(false)
        if (actionModeRef.current === 'jump' && placement) positionJumpVideo()
      })
    }

    window.addEventListener('resize', reposition)
    window.addEventListener('orientationchange', reposition)
    reposition()
    return () => {
      window.removeEventListener('resize', reposition)
      window.removeEventListener('orientationchange', reposition)
      if (frame !== null) window.cancelAnimationFrame(frame)
    }
  }, [hideActionVideo, positionActionVideo, positionJumpVideo, photoRatio])

  const preparePhotographerFallback = useCallback(() => {
    actionUseWebpRef.current = true
    if (webpPreloadsRef.current.length === 0) {
      webpPreloadsRef.current = preloadButidWebps()
    }

    const video = actionVideoRef.current
    video?.pause()
    if (video) {
      video.classList.remove('is-visible')
      video.style.opacity = '0'
    }

    const image = actionImageRef.current
    if (!image) return false
    image.classList.remove('is-fading', 'is-handoff-fade')
    image.classList.remove('is-visible')
    image.dataset.butidImageKind = 'photographer-motion'
    image.style.opacity = '0'
    return true
  }, [])

  const startPhotographerImageAt = useCallback((time) => {
    window.clearTimeout(photographerReadyTimeoutRef.current)
    photographerReadyTimeoutRef.current = null
    const image = actionImageRef.current
    if (!image) {
      hideActionVideo()
      if (countdownDurationRef.current === 0) captureNowRef.current()
      return
    }

    pendingPhotographerStartRef.current = null
    const source = time >= 2.19
      ? butidPhotographerOffWebpSrc
      : time >= 0.44
        ? butidPhotographer3sWebpSrc
        : butidPhotographerWebpSrc
    image.dataset.butidImageKind = 'photographer-motion'
    image.classList.add('is-visible')
    image.style.opacity = '0'
    image.removeAttribute('src')
    image.src = withAssetVersion(source, 1)
    photographerStartTimeRef.current = time
    photographerAnimationStartedAtRef.current = performance.now()
    photographerFlashDeadlineRef.current = photographerAnimationStartedAtRef.current
      + (BUTID_FLASH_TIME - time) * 1000
  }, [hideActionVideo])

  const startActionAt = useCallback((time) => {
    if (actionModeRef.current !== 'photographer') return
    const placement = positionActionVideo(
      photographerPositionedRef.current && Boolean(actionPlacementRef.current),
    )
    photographerPositionedRef.current = Boolean(placement)
    console.log('Photographer final rectangle:', {
      left: placement?.left ?? null,
      top: placement?.top ?? null,
      width: placement?.width ?? null,
      height: placement?.height ?? null,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      chosenSpot: placement?.fallback ? 'fallback' : placement?.spot ?? 'fallback',
      facingMode,
      ratio: selectedPhotoRatio?.label,
      timerN: photographerTimerRef.current,
      startDelay: photographerStartDelayRef.current / 1000,
      startAt: photographerStartTimeRef.current,
      videoReadyState: actionVideoRef.current?.readyState ?? 0,
    })
    if (actionUseWebpRef.current) {
      startPhotographerImageAt(time)
      return
    }

    const video = actionVideoRef.current
    if (!video) return
    video.classList.remove('is-visible')
    video.style.opacity = '0'
    if (video.error) {
      console.error(`Unable to play ${getButidVideoName(video)}:`, video.error)
      if (preparePhotographerFallback()) {
        startPhotographerImageAt(time)
        return
      }
      hideActionVideo()
      if (countdownDurationRef.current === 0) captureNowRef.current()
      return
    }
    if (!actionUseWebpRef.current && video.readyState < 3) {
      pendingPhotographerStartRef.current = time
      window.clearTimeout(photographerReadyTimeoutRef.current)
      photographerReadyTimeoutRef.current = window.setTimeout(() => {
        photographerReadyTimeoutRef.current = null
        if (actionModeRef.current !== 'photographer' || video.readyState >= 3) return
        const elapsed = Math.max(0, (performance.now() - countdownStartRef.current) / 1000)
        const lateStartAt = getPhotographerTime(photographerTimerRef.current, elapsed)
        console.warn('Photographer video did not become ready within 500ms; starting late.')
        if (preparePhotographerFallback()) {
          startPhotographerImageAt(lateStartAt)
        } else if (countdownDurationRef.current === 0) {
          captureNowRef.current()
        }
      }, 500)
      return
    }
    window.clearTimeout(photographerReadyTimeoutRef.current)
    photographerReadyTimeoutRef.current = null
    try {
      video.currentTime = time
      const playPromise = video.play()
      if (playPromise) {
        playPromise.catch(error => {
          if (actionModeRef.current !== 'photographer') return
          console.error(`Unable to play ${getButidVideoName(video)}:`, error)
          if (preparePhotographerFallback()) {
            startPhotographerImageAt(time)
            return
          }
          hideActionVideo()
          if (countdownDurationRef.current === 0) captureNowRef.current()
        })
      }
      photographerReadyTimeoutRef.current = window.setTimeout(() => {
        photographerReadyTimeoutRef.current = null
        if (actionModeRef.current !== 'photographer' || photoLoopPlaybackRef.current) return
        const elapsed = Math.max(0, (performance.now() - countdownStartRef.current) / 1000)
        const lateStartAt = getPhotographerTime(photographerTimerRef.current, elapsed)
        console.warn('Photographer did not start playing within 500ms; switching to the animation fallback.')
        if (preparePhotographerFallback()) {
          startPhotographerImageAt(lateStartAt)
        } else if (countdownDurationRef.current === 0) {
          captureNowRef.current()
        }
      }, 500)
    } catch (error) {
      console.error(`Unable to start ${getButidVideoName(video)}:`, error)
      if (preparePhotographerFallback()) {
        startPhotographerImageAt(time)
        return
      }
      hideActionVideo()
      if (countdownDurationRef.current === 0) captureNowRef.current()
    }
  }, [
    facingMode,
    hideActionVideo,
    positionActionVideo,
    preparePhotographerFallback,
    selectedPhotoRatio?.label,
    startPhotographerImageAt,
  ])

  const startPhotographer = useCallback((seconds) => {
    hideActionVideo()
    photoLoopPlaybackRef.current = false
    const offset = seconds === 0 ? -0.5 : seconds - BUTID_FLASH_TIME
    actionModeRef.current = 'photographer'
    photographerTimerRef.current = seconds
    photographerStartDelayRef.current = Math.max(0, offset * 1000)
    photographerStartTimeRef.current = seconds === 0 ? 3.5 : Math.max(0, -offset)
    photographerAnimationStartedAtRef.current = null
    photographerStartedRef.current = seconds === 0 || offset < 0
    photographerPositionedRef.current = false
    pendingPhotographerStartRef.current = null
    const placement = positionActionVideo(false)
    photographerPositionedRef.current = Boolean(placement)
    console.log('Photographer shutter pressed:', {
      facingMode,
      ratio: selectedPhotoRatio?.label,
      timerSeconds: seconds,
      startDelay: photographerStartDelayRef.current / 1000,
      startAt: photographerStartTimeRef.current,
      chosenSpot: placement?.fallback ? 'fallback' : placement?.spot ?? 'fallback',
      photographerRect: {
        left: placement?.left ?? null,
        top: placement?.top ?? null,
        width: placement?.width ?? null,
        height: placement?.height ?? null,
      },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      videoReadyState: actionVideoRef.current?.readyState ?? 0,
    })
    const video = actionVideoRef.current
    if (!video) {
      console.error('Photographer video element is unavailable.')
      return
    }

    if (!actionUseWebpRef.current && video.dataset.butidActionSource !== `${butidPhotographerSrc}?v=1`) {
      video.dataset.butidActionSource = `${butidPhotographerSrc}?v=1`
      video.src = video.dataset.butidActionSource
      video.load()
    }
    video.pause()
    video.classList.remove('is-visible', 'is-fading', 'is-handoff', 'is-handoff-fade')
    video.style.opacity = '0'
    const image = actionImageRef.current
    if (image) {
      image.classList.remove('is-visible', 'is-fading', 'is-handoff', 'is-handoff-fade')
      image.style.opacity = '0'
      image.removeAttribute('src')
    }

    if (!actionUseWebpRef.current) {
      try {
        if (video.readyState > 0) video.currentTime = 0
        video.currentTime = photographerStartTimeRef.current
      } catch (error) {
        console.warn('Photographer pre-seek is not ready yet:', error)
      }
    }

    window.clearTimeout(photographerIdleTimeoutRef.current)
    if (photographerStartDelayRef.current < 600) {
      pausePeekRef.current(true)
    } else {
      photographerIdleTimeoutRef.current = window.setTimeout(
        () => pausePeekRef.current(true),
        photographerStartDelayRef.current - 600,
      )
    }

    if (photographerStartDelayRef.current === 0) {
      photographerStartedRef.current = true
      pendingPhotographerStartRef.current = photographerStartTimeRef.current
      startActionAt(photographerStartTimeRef.current)
    }
  }, [facingMode, hideActionVideo, positionActionVideo, selectedPhotoRatio?.label, startActionAt])

  const playHappySpin = useCallback(() => {
    const video = spinVideoRef.current
    if (!video || (reducedMotion && !isJumpTest) || !actionPlacementRef.current) {
      hideActionVideo()
      return
    }
    stopVideoFrameChecks()
    window.clearTimeout(actionFadeTimeoutRef.current)
    actionModeRef.current = 'spin'
    if (actionUseWebpRef.current) {
      const image = spinImageRef.current
      if (!image) {
        hideActionVideo()
        return
      }
      image.classList.remove('is-visible', 'is-fading', 'is-handoff', 'is-handoff-fade')
      image.classList.add('is-visible')
      image.style.opacity = '0'
      image.dataset.butidImageKind = 'spin'
      image.removeAttribute('src')
      spinStartReportedRef.current = false
      image.src = withAssetVersion(butidHappySpinWebpSrc, 1)
      return
    }

    video.pause()
    video.classList.remove('is-visible', 'is-fading', 'is-handoff-fade')
    video.style.opacity = '0'
    spinStartReportedRef.current = false
    try {
      video.currentTime = 0
      video.classList.add('is-visible')
      const playPromise = video.play()
      if (playPromise) {
        playPromise.catch(error => {
          console.error(`Unable to play ${getButidVideoName(video)}:`, error)
          fadePhotographerOut()
          video.style.opacity = '0'
          actionModeRef.current = null
        })
      }
    } catch (error) {
      console.error(`Unable to start ${getButidVideoName(video)}:`, error)
      fadePhotographerOut()
      video.style.opacity = '0'
      actionModeRef.current = null
    }
  }, [fadePhotographerOut, hideActionVideo, isJumpTest, reducedMotion, stopVideoFrameChecks])

  const playRandomlyPositionedSpin = useCallback(() => {
    actionStartFrameRef.current = window.requestAnimationFrame(() => {
      actionStartFrameRef.current = null
      fadePhotographerOut()
      const placement = positionActionVideo(false)
      if (!placement) {
        hideActionVideo()
        return
      }
      console.log('Spin placed:', placement.fallback ? 'fallback corner' : placement.spot, {
        left: placement.left,
        top: placement.top,
        width: placement.width,
        height: placement.height,
      })
      playHappySpin()
    })
  }, [fadePhotographerOut, hideActionVideo, playHappySpin, positionActionVideo])

  const fallbackToSpin = useCallback(reason => {
    if (actionModeRef.current !== 'jump') return
    if (reason) console.error('Jump failed; falling back to happy spin:', reason)
    hideActionVideo()
    playRandomlyPositionedSpin()
  }, [hideActionVideo, playRandomlyPositionedSpin])

  const playJump = useCallback(() => {
    const video = jumpVideoRef.current
    if ((reducedMotion && !isJumpTest) || !actionPlacementRef.current) {
      hideActionVideo()
      return
    }
    if (!video) {
      actionModeRef.current = 'jump'
      fallbackToSpin(new Error('Jump video element is unavailable'))
      return
    }
    if (!positionJumpVideo()) {
      actionModeRef.current = 'jump'
      fallbackToSpin(null)
      return
    }

    stopVideoFrameChecks()
    window.clearTimeout(actionFadeTimeoutRef.current)
    actionModeRef.current = 'jump'
    video.pause()
    video.classList.remove('is-visible', 'is-fading', 'is-handoff', 'is-handoff-fade')
    video.style.opacity = '0'
    try {
      video.currentTime = 0
      const playPromise = video.play()
      if (playPromise) {
        playPromise.catch(error => fallbackToSpin(error))
      }
    } catch (error) {
      fallbackToSpin(error)
    }
  }, [fallbackToSpin, hideActionVideo, isJumpTest, positionJumpVideo, reducedMotion, stopVideoFrameChecks])

  const playPostCaptureSpin = useCallback(() => {
    if (reducedMotion && !isJumpTest) {
      hideActionVideo()
      return
    }

    if (isJumpTest) {
      console.log('Jump forced for animation test')
      playJump()
    } else {
      console.log('Spin chosen after photo capture')
      playRandomlyPositionedSpin()
    }
  }, [
    hideActionVideo,
    isJumpTest,
    playJump,
    playRandomlyPositionedSpin,
    reducedMotion,
  ])

  const checkPhotographerFrame = useCallback(() => {
    if (actionUseWebpRef.current) {
      function checkImageFlash() {
        if (actionModeRef.current !== 'photographer') return
        if (performance.now() >= photographerFlashDeadlineRef.current) {
          captureNowRef.current()
          return
        }
        videoCheckFrameRef.current = window.requestAnimationFrame(checkImageFlash)
      }
      checkImageFlash()
      return
    }

    const video = actionVideoRef.current
    if (!video || actionModeRef.current !== 'photographer') return
    function checkFrame() {
      if (actionModeRef.current !== 'photographer') return
      if (video.currentTime >= BUTID_FLASH_TIME) {
        captureNowRef.current()
        return
      }
      if (typeof video.requestVideoFrameCallback === 'function') {
        videoFrameRef.current = video.requestVideoFrameCallback(checkFrame)
      } else {
        videoCheckFrameRef.current = window.requestAnimationFrame(checkFrame)
      }
    }
    checkFrame()
  }, [])

  const handleActionLoadedData = () => {
    if (actionModeRef.current !== 'photographer') return
    const video = actionVideoRef.current
    if (!video || video.readyState < 3) return
    const elapsed = Math.max(0, (performance.now() - countdownStartRef.current) / 1000)
    if (elapsed < photographerStartDelayRef.current / 1000) {
      video.pause()
      video.currentTime = photographerStartTimeRef.current
      return
    }
    photographerStartedRef.current = true
    pendingPhotographerStartRef.current = null
    if (video.paused) startActionAt(getPhotographerTime(photographerTimerRef.current, elapsed))
  }

  const handleActionPlaying = () => {
    if (actionModeRef.current !== 'photographer') return
    const video = actionVideoRef.current
    if (!video) return
    photoLoopPlaybackRef.current = true
    console.log('Photographer playing fired:', { currentTime: video.currentTime })
    video.classList.add('is-visible')
    video.style.opacity = '1'
    video.style.visibility = 'visible'
    fadePeekHandoff()
    window.clearTimeout(photographerReadyTimeoutRef.current)
    photographerReadyTimeoutRef.current = null
    window.clearTimeout(actionFallbackTimeoutRef.current)
    actionFallbackTimeoutRef.current = null
    checkPhotographerFrame()
  }

  const handleActionEnded = () => {
    const video = actionVideoRef.current
    if (!video) return
    if (actionModeRef.current !== 'photographer') return
    if (video.currentTime >= BUTID_FLASH_TIME) {
      captureNowRef.current()
      return
    }
    console.warn(`${getButidVideoName(video)} ended before capture reached the flash.`)
    const elapsed = Math.max(0, (performance.now() - countdownStartRef.current) / 1000)
    if (preparePhotographerFallback()) {
      startPhotographerImageAt(getPhotographerTime(photographerTimerRef.current, elapsed))
    } else if (countdownDurationRef.current === 0) {
      captureNowRef.current()
    }
  }

  const handleActionError = event => {
    const video = event.currentTarget
    if (actionUseWebpRef.current) return
    console.error(`Unable to load ${getButidVideoName(video)}:`, video.error)
    if (!actionUseWebpRef.current) {
      if (actionModeRef.current === 'photographer') {
        const shouldStartMotion = photographerStartedRef.current
        const elapsed = Math.max(0, (performance.now() - countdownStartRef.current) / 1000)
        const startTime = getPhotographerTime(photographerTimerRef.current, elapsed)
        if (preparePhotographerFallback(!shouldStartMotion)) {
          if (shouldStartMotion) {
            pendingPhotographerStartRef.current = null
            startPhotographerImageAt(startTime)
          }
          return
        }
      }
    }
    const shouldCaptureWithoutTimer = actionModeRef.current === 'photographer'
      && countdownDurationRef.current === 0
    hideActionVideo()
    if (shouldCaptureWithoutTimer) captureNowRef.current()
  }

  const handleSpinPlaying = () => {
    if (actionModeRef.current !== 'spin') return
    const video = spinVideoRef.current
    if (!video) return
    video.style.opacity = '1'
    if (!spinStartReportedRef.current) {
      spinStartReportedRef.current = true
      console.log('spin start')
    }
    fadePhotographerOut()
  }

  const handleSpinEnded = () => {
    if (actionModeRef.current !== 'spin') return
    const video = spinVideoRef.current
    if (!video) return
    console.log('spin end')
    video.classList.add('is-fading')
    video.style.opacity = '0'
    actionFadeTimeoutRef.current = window.setTimeout(hideActionVideo, 300)
  }

  const handleJumpPlaying = () => {
    if (actionModeRef.current !== 'jump') return
    const video = jumpVideoRef.current
    if (!video) return
    video.classList.add('is-visible')
    video.style.opacity = '1'
    fadePhotographerOut()
  }

  const handleJumpEnded = () => {
    if (actionModeRef.current !== 'jump') return
    const video = jumpVideoRef.current
    if (!video) return
    video.classList.add('is-fading')
    video.style.opacity = '0'
    actionFadeTimeoutRef.current = window.setTimeout(hideActionVideo, 300)
  }

  const handleJumpError = event => {
    const video = event.currentTarget
    if (actionModeRef.current !== 'jump') return
    video.pause()
    video.style.opacity = '0'
    fallbackToSpin(video.error || new Error(`Unable to load ${getButidVideoName(video)}`))
  }

  const handleSpinError = event => {
    const video = event.currentTarget
    console.error(`Unable to load ${getButidVideoName(video)}:`, video.error)
    if (!actionUseWebpRef.current) {
      actionUseWebpRef.current = true
      webpPreloadsRef.current = preloadButidWebps()
      if (actionModeRef.current === 'spin') {
        playHappySpin()
        return
      }
    }
    fadePhotographerOut()
    video.pause()
    video.style.opacity = '0'
    actionModeRef.current = null
  }

  const handleActionImageLoaded = event => {
    if (!actionUseWebpRef.current || actionModeRef.current !== 'photographer') return
    const image = event.currentTarget
    photoLoopPlaybackRef.current = true
    console.log('Photographer fallback playing:', { currentTime: photographerStartTimeRef.current })
    image.classList.add('is-visible')
    image.style.opacity = '1'
    image.style.visibility = 'visible'
    fadePeekHandoff()
    window.clearTimeout(actionFallbackTimeoutRef.current)
    actionFallbackTimeoutRef.current = null
    checkPhotographerFrame()
  }

  const handleActionImageError = event => {
    if (!actionUseWebpRef.current || actionModeRef.current !== 'photographer') return
    const image = event.currentTarget
    const filename = image.currentSrc.split('/').pop()?.split('?')[0] || 'Butid photographer image'
    console.error(`Unable to load ${filename}.`)
    const shouldCaptureWithoutTimer = actionModeRef.current === 'photographer'
      && countdownDurationRef.current === 0
    hideActionVideo()
    if (shouldCaptureWithoutTimer) captureNowRef.current()
  }

  const handleSpinImageLoaded = event => {
    if (!actionUseWebpRef.current || actionModeRef.current !== 'spin') return
    const image = event.currentTarget
    image.style.opacity = '1'
    if (!spinStartReportedRef.current) {
      spinStartReportedRef.current = true
      console.log('spin start')
    }
    fadePhotographerOut()
    window.clearTimeout(actionFadeTimeoutRef.current)
    actionFadeTimeoutRef.current = window.setTimeout(() => {
      if (actionModeRef.current !== 'spin') return
      image.classList.add('is-fading')
      image.style.opacity = '0'
      actionFadeTimeoutRef.current = window.setTimeout(() => {
        console.log('spin end')
        hideActionVideo()
      }, 300)
    }, 7200)
  }

  const handleSpinImageError = event => {
    if (!actionUseWebpRef.current || actionModeRef.current !== 'spin') return
    const image = event.currentTarget
    const filename = image.currentSrc.split('/').pop()?.split('?')[0] || 'Butid happy spin image'
    console.error(`Unable to load ${filename}.`)
    fadePhotographerOut()
    image.style.opacity = '0'
    actionModeRef.current = null
  }

  useEffect(() => {
    if (!reducedMotion || isSaluteTest || !saluteVisibleRef.current) return
    saluteVideoRef.current?.pause()
    setSaluteVideoFailed(true)
  }, [isSaluteTest, reducedMotion])

  const hideSaluteNow = useCallback((resumeCamera = false) => {
    window.clearTimeout(saluteTimeoutRef.current)
    window.clearTimeout(saluteFadeTimeoutRef.current)
    saluteTimeoutRef.current = null
    saluteFadeTimeoutRef.current = null
    saluteVisibleRef.current = false
    setSaluteVisible(false)
    setSaluteFading(false)
    saluteVideoRef.current?.pause()
    if (resumeCamera) {
      if (streamRef.current?.active) {
        setPreviewSrc(null)
        setDriveUrl(null)
        setStatus('')
        setPhotoProcessing(false)
        finalPhotoCanvasRef.current = null
        setPhase('camera')
      } else {
        void restartCameraAfterSaluteRef.current?.()
      }
    }
  }, [])

  const dismissSalute = useCallback(() => {
    if (!saluteVisibleRef.current) return
    window.clearTimeout(saluteTimeoutRef.current)
    saluteTimeoutRef.current = null
    setSaluteFading(true)
    window.clearTimeout(saluteFadeTimeoutRef.current)
    saluteFadeTimeoutRef.current = window.setTimeout(() => hideSaluteNow(true), 300)
  }, [hideSaluteNow])

  const showSavedCard = useCallback((reason = 'Drive save succeeded') => {
    const video = saluteVideoRef.current
    const shouldReduceMotion = reducedMotion && !isSaluteTest
    console.log('Salute card shown:', reason)
    saluteVisibleRef.current = true
    setSaluteVisible(true)
    setSaluteFading(false)
    setSaluteVideoFailed(shouldReduceMotion)
    if (shouldReduceMotion) {
      console.log('Salute video omitted because reduced motion is enabled')
    }
    if (!shouldReduceMotion && video) {
      const handlePlayFailure = error => {
        if (!saluteVisibleRef.current) return
        console.error('Unable to play Butid salute:', error)
        setSaluteVideoFailed(true)
      }
      try {
        if (video.readyState > 0) video.currentTime = 0
        video.play()?.catch(handlePlayFailure)
      } catch (error) {
        handlePlayFailure(error)
      }
    } else if (!video) {
      console.log('Salute video was not available when the card was shown')
    }
    window.clearTimeout(saluteTimeoutRef.current)
    saluteTimeoutRef.current = window.setTimeout(dismissSalute, 7500)
  }, [dismissSalute, isSaluteTest, reducedMotion])

  const saluteTestShownRef = useRef(false)
  useEffect(() => {
    if (
      !isSaluteTest
      || saluteTestShownRef.current
      || step !== 'done'
      || phase !== 'camera'
    ) return
    saluteTestShownRef.current = true
    hideActionVideo()
    showSavedCard('?test=salute')
  }, [hideActionVideo, isSaluteTest, phase, showSavedCard, step])

  const hideSavingOverlayNow = useCallback(() => {
    window.clearTimeout(savingStillTimeoutRef.current)
    window.clearTimeout(savingOverlayTimeoutRef.current)
    savingStillTimeoutRef.current = null
    savingOverlayTimeoutRef.current = null
    saveFlowRef.current?.abortController?.abort()
    saveFlowRef.current = null
    setSavingOverlayVisible(false)
    setSavingOverlayFading(false)
    setSavingStillTaking(false)
    savingDanceVideoRef.current?.pause()
  }, [])

  const finishSaveFlow = useCallback(flow => {
    if (
      saveFlowRef.current !== flow
      || flow.finalizing
      || !flow.outcome
    ) return

    flow.finalizing = true
    window.clearTimeout(savingStillTimeoutRef.current)
    savingStillTimeoutRef.current = null
    const finish = () => {
      if (saveFlowRef.current !== flow) return
      setSavingOverlayFading(true)
      savingOverlayTimeoutRef.current = window.setTimeout(() => {
        if (saveFlowRef.current !== flow) return
        setSavingOverlayVisible(false)
        setSavingOverlayFading(false)
        setSavingStillTaking(false)
        savingDanceVideoRef.current?.pause()
        saveFlowRef.current = null
        flow.onComplete(flow.outcome)
      }, 200)
    }

    if (!flow.overlayStartedAt) {
      saveFlowRef.current = null
      flow.onComplete(flow.outcome)
      return
    }

    const overlayDuration = Date.now() - flow.overlayStartedAt
    const remaining = Math.max(0, 1200 - overlayDuration)
    savingOverlayTimeoutRef.current = window.setTimeout(finish, remaining)
  }, [])

  const showSavingOverlay = useCallback(flow => {
    if (
      saveFlowRef.current !== flow
      || flow.outcome
      || flow.overlayStartedAt
    ) return

    flow.overlayStartedAt = Date.now()
    setSavingOverlayVisible(true)
    setSavingOverlayFading(false)
    setSavingStillTaking(false)
    pausePeekRef.current(true)

    const danceVideo = savingDanceVideoRef.current
    if (reducedMotion) {
      danceVideo?.pause()
    } else if (danceVideo && !savingDanceFailed) {
      try {
        danceVideo.currentTime = 0
        danceVideo.play()?.catch(error => {
          if (saveFlowRef.current !== flow) return
          console.warn('Unable to play the Butid saving animation:', error)
          setSavingDanceFailed(true)
        })
      } catch (error) {
        console.warn('Unable to start the Butid saving animation:', error)
        setSavingDanceFailed(true)
      }
    }

    savingStillTimeoutRef.current = window.setTimeout(() => {
      if (saveFlowRef.current === flow && !flow.outcome) {
        setSavingStillTaking(true)
      }
    }, 20000)
  }, [reducedMotion, savingDanceFailed])

  const beginSaveFlow = useCallback(onComplete => {
    window.clearTimeout(savingStillTimeoutRef.current)
    window.clearTimeout(savingOverlayTimeoutRef.current)
    setSavingOverlayVisible(false)
    setSavingOverlayFading(false)
    setSavingStillTaking(false)
    const flow = {
      overlayStartedAt: 0,
      outcome: null,
      onComplete,
      finalizing: false,
      abortController: null,
    }
    saveFlowRef.current = flow
    showSavingOverlay(flow)
    return flow
  }, [showSavingOverlay])

  const completeSaveFlow = useCallback((flow, outcome) => {
    if (saveFlowRef.current !== flow) return
    flow.outcome = outcome
    finishSaveFlow(flow)
  }, [finishSaveFlow])

  useEffect(() => {
    if (
      reducedMotion
      && !isPhotographerTest
      && !isJumpTest
      && actionModeRef.current !== 'photographer'
    ) hideActionVideo()
  }, [hideActionVideo, isJumpTest, reducedMotion, isPhotographerTest])

  const handleSaluteError = event => {
    if (!saluteVisibleRef.current) return
    console.error('Unable to load Butid salute:', event.currentTarget.error)
    setSaluteVideoFailed(true)
  }

  const startCamera = useCallback(async (facing, { preserveAnimations = false } = {}) => {
    if (!preserveAnimations) {
      hideActionVideo()
      hideSavingOverlayNow()
      clearCountdown()
    }
    captureTriggeredRef.current = false
    if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop())
    streamRef.current = null
    pendingStreamRef.current = null
    setPreviewSrc(null)
    setStatus('')
    setDriveUrl(null)
    setPhase('camera')
    setPhotoProcessing(false)
    finalPhotoCanvasRef.current = null
    setCameraSize(null)
    setFlashSupported(false)
    setFlashEnabled(false)
    try {
      const videoConstraints = {
        facingMode: facing,
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      }
      const s = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false
      })
      streamRef.current = s
      pendingStreamRef.current = s
      const track = s.getVideoTracks()[0]
      let capabilities
      try {
        capabilities = track?.getCapabilities?.()
      } catch (error) {
        console.warn('Unable to read camera capabilities:', error)
      }
      setFlashSupported(capabilities?.torch === true)
      console.log('Camera track settings:', {
        facingMode: facing,
        settings: track?.getSettings?.(),
      })
      // Assign immediately if video element already exists
      if (videoRef.current) {
        videoRef.current.srcObject = s
        pendingStreamRef.current = null
      }
      const zoomRange = capabilities?.zoom
      if (zoomRange && Number.isFinite(zoomRange.min)) {
        try {
          await track.applyConstraints({ advanced: [{ zoom: zoomRange.min }] })
          console.log('Camera zoom set to minimum:', zoomRange.min)
        } catch (error) {
          console.warn('Unable to set camera zoom to its minimum:', error)
        }
      }
    } catch (error) {
      console.error('Unable to start camera:', error)
      setStatus('⚠️ Camera access denied or unavailable.')
    }
  }, [clearCountdown, hideActionVideo, hideSavingOverlayNow])

  useEffect(() => {
    restartCameraAfterSaluteRef.current = () => startCamera(facingMode)
  }, [facingMode, startCamera])

  // Attach an available camera stream when the live video element mounts.
  useEffect(() => {
    if (step !== 'done' && step !== 'tutorial') return
    const video = videoRef.current
    const stream = pendingStreamRef.current || (phase === 'camera' ? streamRef.current : null)
    if (!video || !stream) return
    video.srcObject = stream
    if (pendingStreamRef.current === stream) pendingStreamRef.current = null
  }, [phase, step])

  // Returning visitor who checked "Don't show again" — skip T&C after welcome
  // Camera is NEVER called on mount
  useEffect(() => () => {
    if (streamRef.current) streamRef.current.getTracks().forEach(track => track.stop())
    revokeGalleryObjectUrls()
    pendingObjectUrlRevokesRef.current.forEach(url => URL.revokeObjectURL(url))
    pendingObjectUrlRevokesRef.current.clear()
    if (thumbnailObjectUrlRef.current) {
      URL.revokeObjectURL(thumbnailObjectUrlRef.current)
      thumbnailObjectUrlRef.current = null
    }
  }, [revokeGalleryObjectUrls])

  useEffect(() => () => {
    if (countdownFrameRef.current !== null) {
      window.cancelAnimationFrame(countdownFrameRef.current)
    }
    window.clearTimeout(saluteTimeoutRef.current)
    window.clearTimeout(saluteFadeTimeoutRef.current)
    window.clearTimeout(savingStillTimeoutRef.current)
    window.clearTimeout(savingOverlayTimeoutRef.current)
    window.clearTimeout(sharedDeviceCleanupTimeoutRef.current)
    saveFlowRef.current?.abortController?.abort()
    saveFlowRef.current = null
    window.clearTimeout(peekHandoffTimeoutRef.current)
    if (peekHandoffRef.current) peekHandoffRef.current.video.pause()
    peekHandoffRef.current = null
    saluteVideoRef.current?.pause()
    savingDanceVideoRef.current?.pause()
    hideActionVideo()
  }, [hideActionVideo])

  const startTutorial = useCallback(() => {
    setTutorialStepIndex(0)
    setCameraToolsVisible(true)
    setStep('tutorial')
    startCamera('environment')
  }, [startCamera])

  const handleWelcomeNext = (selectedCouncil) => {
    setCouncil(selectedCouncil)
    if (alreadySkipped.current) {
      if (tutorialAlreadySeen.current) {
        setStep('done')
        startCamera('environment')
      } else {
        startTutorial()
      }
    } else {
      setStep('tnc')
    }
  }

  const acceptTnc = useCallback((dontShow) => {
    if (dontShow) localStorage.setItem(TNC_SKIP_KEY, '1')
    if (tutorialAlreadySeen.current) {
      setStep('done')
      startCamera('environment')
    } else {
      startTutorial()
    }
  }, [startCamera, startTutorial])

  const finishTutorial = useCallback(() => {
    try {
      localStorage.setItem(TUTORIAL_SEEN_KEY, '1')
      tutorialAlreadySeen.current = true
    } catch (error) {
      console.warn('Unable to save the tutorial preference:', error)
    }
    setCameraToolsVisible(false)
    setStep('done')
  }, [])

  const flipCamera = useCallback(() => {
    const next = facingMode === 'environment' ? 'user' : 'environment'
    setFacingMode(next)
    return startCamera(next, { preserveAnimations: true })
  }, [facingMode, startCamera])

  const toggleFlash = async () => {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track || !flashSupported) return
    const next = !flashEnabled
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] })
      setFlashEnabled(next)
    } catch (error) {
      setStatus(`Flash could not be ${next ? 'enabled' : 'disabled'}: ${error.message}`)
    }
  }

  const capture = useCallback(() => {
    const video  = videoRef.current
    const canvas = canvasRef.current
    if (!video?.videoWidth) {
      photoLoopCaptureResolverRef.current?.({
        played: false,
        reason: 'camera preview was not ready at capture',
      })
      clearCountdown()
      setStatus('Camera is still starting. Try again in a moment.')
      return
    }
    if (captureTriggeredRef.current) return
    const videoTime = actionUseWebpRef.current && photographerAnimationStartedAtRef.current !== null
      ? photographerStartTimeRef.current
        + (performance.now() - photographerAnimationStartedAtRef.current) / 1000
      : actionVideoRef.current?.currentTime ?? null
    console.log('Photographer capture timing:', {
      facingMode,
      ratio: selectedPhotoRatio?.label,
      timerSeconds: photographerTimerRef.current,
      capturedAt: performance.now(),
      elapsedSeconds: Math.max(0, (performance.now() - countdownStartRef.current) / 1000),
      videoCurrentTime: videoTime,
    })
    const photographerPlayedBeforeCapture = photoLoopPlaybackRef.current
    captureTriggeredRef.current = true
    finalPhotoCanvasRef.current = null
    clearCountdown(true)
    stopPeekRef.current()
    const ratio = selectedPhotoRatio?.ratio ?? PHOTO_RATIOS[0].ratio
    const ratioKey = selectedPhotoRatio?.value ?? PHOTO_RATIOS[0].value
    const crop = getCropRect(video.videoWidth, video.videoHeight, ratio)
    const outputSize = getPhotoCanvasSize(crop, ratio)
    canvas.width = outputSize.width
    canvas.height = outputSize.height
    const ctx = canvas.getContext('2d')
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0)
      ctx.scale(-1, 1)
    }
    ctx.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height)
    if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop())
    const photoId = createPhotoId()
    const createdAt = Date.now()
    const ratioLabel = selectedPhotoRatio?.label ?? PHOTO_RATIOS[0].label
    const applyTemplate = useTemplate
    lastGalleryPhotoIdRef.current = photoId
    galleryDataRevisionRef.current += 1
    setPhotoProcessing(applyTemplate)
    setStatus(applyTemplate ? 'Applying template…' : '')

    const finishCapture = async () => {
      let templateFailed = false
      let finalPhotoCanvas = canvas
      if (applyTemplate) {
        try {
          const frameImage = await loadTemplateFrame(ratioKey)
          const framedPhoto = createFramedPhotoCanvas(canvas, ratioKey, frameImage)
          finalPhotoCanvas = framedPhoto
        } catch (error) {
          console.error('Unable to apply the selected template; keeping the raw photo:', error)
          templateFailed = true
        }
      }

      let capturedPhoto
      try {
        capturedPhoto = finalPhotoCanvas.toDataURL('image/png')
      } catch (error) {
        console.error('Unable to create the captured photo preview:', error)
        setPhotoProcessing(false)
        setStatus('Could not prepare the photo preview. Please retake it.')
        return
      }

      finalPhotoCanvasRef.current = finalPhotoCanvas
      galleryPhotoWriteRef.current = canvasToBlob(finalPhotoCanvas).then(async blob => {
        const photo = {
          id: photoId,
          createdAt,
          ratio: ratioLabel,
          council,
          savedToDrive: false,
          driveUrl: null,
          blob,
        }
        await addGalleryPhoto(photo)
        latestGalleryPhotoIdRef.current = photoId
        setGalleryThumbnailFromBlob(blob)
        return photo
      }).catch(error => {
        console.warn('Unable to store this captured photo in the gallery:', error)
        return null
      })

      setPreviewSrc(capturedPhoto)
      setPhase('preview')
      setPhotoProcessing(false)
      setStatus(templateFailed ? 'Template could not be applied; your original photo was kept.' : '')
      photoLoopCaptureResolverRef.current?.({
        played: photographerPlayedBeforeCapture,
        reason: photographerPlayedBeforeCapture
          ? undefined
          : 'photographer never became visible and played before capture',
      })
      playPostCaptureSpin()
    }

    void finishCapture()
  }, [
    clearCountdown,
    council,
    facingMode,
    playPostCaptureSpin,
    selectedPhotoRatio?.label,
    selectedPhotoRatio?.ratio,
    selectedPhotoRatio?.value,
    setGalleryThumbnailFromBlob,
    useTemplate,
  ])
  const setTimerPreference = useCallback(nextTimer => {
    setTimerSeconds(nextTimer)
    try {
      localStorage.setItem(PHOTO_TIMER_STORAGE_KEY, String(nextTimer))
    } catch (error) {
      console.warn('Unable to save the photo timer preference:', error)
    }
  }, [])

  const setTemplatePreference = useCallback(enabled => {
    setUseTemplate(enabled)
    try {
      localStorage.setItem(PHOTO_TEMPLATE_STORAGE_KEY, String(enabled))
    } catch (error) {
      console.warn('Unable to save the template preference:', error)
    }
  }, [])

  const toggleTemplate = () => setTemplatePreference(!useTemplate)

  const cycleTimer = () => {
    const currentIndex = PHOTO_TIMER_OPTIONS.indexOf(timerSeconds)
    const nextTimer = PHOTO_TIMER_OPTIONS[(currentIndex + 1) % PHOTO_TIMER_OPTIONS.length]
    setTimerPreference(nextTimer)
  }

  const cyclePhotoRatio = () => {
    const currentIndex = PHOTO_RATIOS.findIndex(option => option.value === photoRatio)
    const nextRatio = PHOTO_RATIOS[(currentIndex + 1) % PHOTO_RATIOS.length].value
    setPhotoRatio(nextRatio)
    try {
      localStorage.setItem(PHOTO_RATIO_STORAGE_KEY, nextRatio)
    } catch (error) {
      console.warn('Unable to save the photo ratio preference:', error)
    }
    try {
      sessionStorage.setItem(PHOTO_RATIO_STORAGE_KEY, nextRatio)
    } catch (error) {
      console.warn('Unable to save the session photo ratio preference:', error)
    }
  }

  const handleShutterClick = useCallback(() => {
    if (countdownActive) {
      clearCountdown()
      return
    }
    captureNowRef.current = capture
    captureTriggeredRef.current = false
    if (timerSeconds === 0) {
      countdownStartRef.current = performance.now()
      countdownDurationRef.current = 0
      startPhotographer(0)
      if (actionModeRef.current !== 'photographer') {
        capture()
        return
      }
      actionFallbackTimeoutRef.current = window.setTimeout(() => {
        if (!captureTriggeredRef.current) captureNowRef.current()
      }, 800)
      return
    }

    const startedAt = performance.now()
    const duration = timerSeconds * 1000
    countdownStartRef.current = startedAt
    countdownDurationRef.current = duration
    countdownDisplayedRef.current = timerSeconds
    setCountdownValue(timerSeconds)
    setCountdownActive(true)
    startPhotographer(timerSeconds)

    const updateCountdown = () => {
      const elapsed = performance.now() - countdownStartRef.current
      const expectedVideoTime = getPhotographerTime(timerSeconds, elapsed / 1000)
      if (
        actionModeRef.current === 'photographer'
        && !photographerStartedRef.current
        && elapsed >= photographerStartDelayRef.current
      ) {
        photographerStartedRef.current = true
        pendingPhotographerStartRef.current = expectedVideoTime
        startActionAt(expectedVideoTime)
      } else if (
        actionModeRef.current === 'photographer'
        && !actionUseWebpRef.current
        && photographerStartedRef.current
        && actionVideoRef.current?.readyState >= 3
        && actionVideoRef.current.paused
        && pendingPhotographerStartRef.current !== null
      ) {
        pendingPhotographerStartRef.current = null
        startActionAt(expectedVideoTime)
      } else if (
        actionModeRef.current === 'photographer'
        && !actionUseWebpRef.current
        && photographerStartedRef.current
        && actionVideoRef.current?.readyState < 3
      ) {
        pendingPhotographerStartRef.current = expectedVideoTime
      } else if (
        actionModeRef.current === 'photographer'
        && !actionUseWebpRef.current
        && actionVideoRef.current?.readyState >= 3
        && !actionVideoRef.current.paused
        && expectedVideoTime < BUTID_FLASH_TIME
        && Math.abs(actionVideoRef.current.currentTime - expectedVideoTime) > 0.5
      ) {
        startActionAt(expectedVideoTime)
      }

      if (elapsed >= countdownDurationRef.current) {
        captureNowRef.current()
        return
      }
      const nextValue = Math.ceil((countdownDurationRef.current - elapsed) / 1000)
      if (nextValue !== countdownDisplayedRef.current) {
        countdownDisplayedRef.current = nextValue
        setCountdownValue(nextValue)
      }
      countdownFrameRef.current = window.requestAnimationFrame(updateCountdown)
    }
    countdownFrameRef.current = window.requestAnimationFrame(updateCountdown)
  }, [capture, clearCountdown, countdownActive, startActionAt, startPhotographer, timerSeconds])

  useEffect(() => {
    photoLoopActionsRef.current = {
      facingMode,
      setTimerPreference,
      setPhotoRatio,
      flipCamera,
      startCamera,
      handleShutterClick,
    }
  }, [facingMode, flipCamera, handleShutterClick, setPhotoRatio, setTimerPreference, startCamera])

  useEffect(() => {
    if (!isPhotoLoopTest || step !== 'done' || photoLoopStartedRef.current) return undefined

    photoLoopStartedRef.current = true
    let cancelled = false
    const combinations = PHOTO_TIMER_OPTIONS.flatMap(timer => (
      PHOTO_RATIOS.flatMap(ratio => ['environment', 'user'].map(facing => ({
        timer,
        ratio: ratio.value,
        facing,
        ratioLabel: ratio.label,
      })))
    ))

    const waitForCamera = () => new Promise(resolve => {
      const video = videoRef.current
      if (!video) {
        resolve(false)
        return
      }
      if (video.srcObject === streamRef.current && video.readyState >= 2 && video.videoWidth > 0) {
        resolve(true)
        return
      }
      let timeout
      const finish = ready => {
        window.clearTimeout(timeout)
        video.removeEventListener('loadedmetadata', onReady)
        video.removeEventListener('error', onError)
        resolve(ready)
      }
      const onReady = () => finish(
        video.srcObject === streamRef.current && video.readyState >= 2 && video.videoWidth > 0,
      )
      const onError = () => finish(false)
      video.addEventListener('loadedmetadata', onReady, { once: true })
      video.addEventListener('error', onError, { once: true })
      timeout = window.setTimeout(() => finish(
        video.srcObject === streamRef.current && video.readyState >= 2 && video.videoWidth > 0,
      ), 10000)
    })

    const runPhotoLoop = async () => {
      for (const combo of combinations) {
        if (cancelled) return
        try {
          let actions = photoLoopActionsRef.current
          actions.setTimerPreference(combo.timer)
          actions.setPhotoRatio(combo.ratio)
          try {
            localStorage.setItem(PHOTO_RATIO_STORAGE_KEY, combo.ratio)
            sessionStorage.setItem(PHOTO_RATIO_STORAGE_KEY, combo.ratio)
          } catch (error) {
            console.warn('Unable to persist the photo-loop ratio:', error)
          }
          if (actions.facingMode !== combo.facing) {
            await actions.flipCamera()
          } else {
            await actions.startCamera(combo.facing)
          }
          const cameraReady = await waitForCamera()
          if (!cameraReady) {
            console.error('Photographer photo-loop FAIL:', {
              timer: combo.timer,
              ratio: combo.ratioLabel,
              facing: combo.facing,
              reason: 'camera preview did not become ready',
            })
            continue
          }
          await new Promise(resolve => window.requestAnimationFrame(
            () => window.requestAnimationFrame(resolve),
          ))
          if (cancelled) return
          let captureTimeout
          const result = new Promise(resolve => {
            const finish = outcome => {
              window.clearTimeout(captureTimeout)
              photoLoopCaptureResolverRef.current = null
              resolve(outcome)
            }
            photoLoopCaptureResolverRef.current = finish
            captureTimeout = window.setTimeout(
              () => finish({ played: false, reason: 'capture timed out' }),
              combo.timer * 1000 + 3000,
            )
          })
          actions = photoLoopActionsRef.current
          actions.handleShutterClick()
          const outcome = await result
          if (!outcome.played) {
            console.error('Photographer photo-loop FAIL:', {
              timer: combo.timer,
              ratio: combo.ratioLabel,
              facing: combo.facing,
              reason: outcome.reason || 'photographer did not play before capture',
            })
          } else {
            console.log('Photographer photo-loop PASS:', {
              timer: combo.timer,
              ratio: combo.ratioLabel,
              facing: combo.facing,
            })
          }
          await new Promise(resolve => window.setTimeout(resolve, 100))
        } catch (error) {
          console.error('Photographer photo-loop FAIL:', {
            timer: combo.timer,
            ratio: combo.ratioLabel,
            facing: combo.facing,
            reason: error.message,
          })
        }
      }
      if (!cancelled) console.log('Photographer photo-loop complete.')
    }

    runPhotoLoop()
    return () => {
      cancelled = true
      photoLoopCaptureResolverRef.current = null
    }
  }, [isPhotoLoopTest, step])

  const retake = () => startCamera(facingMode)

  const save = async (andRetake = false) => {
    hideActionVideo()
    hideSaluteNow()
    setPhase('uploading')
    setStatus('Uploading…')
    let uploadBody
    let uploadBlobPromise
    try {
      const uploadCanvas = finalPhotoCanvasRef.current
      if (!uploadCanvas?.width || !uploadCanvas?.height) {
        throw new Error('Photo is not available. Please retake it.')
      }
      uploadBody = await createUploadRequestBody(uploadCanvas, council)
      uploadBlobPromise = canvasToBlob(uploadCanvas).catch(error => {
        console.warn('Unable to prepare the saved photo for the local gallery:', error)
        return null
      })
    } catch (error) {
      setStatus(`❌ Could not prepare photo: ${error.message}`)
      setPhase('preview')
      return
    }

    const abortController = new AbortController()
    const timeout = window.setTimeout(() => abortController.abort(), 120000)
    const uploadRequest = fetch(UPLOAD_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: uploadBody,
      signal: abortController.signal,
    })
    const flow = beginSaveFlow(outcome => {
      if (!outcome.success) {
        const message = outcome.error.name === 'AbortError'
          ? 'Upload timed out after 120 seconds. Please try again.'
          : `❌ Upload failed: ${outcome.error.message}`
        setStatus(message)
        setPhase('preview')
        return
      }

      setDriveUrl(outcome.url)
      setPhase('done')
      hideActionVideo()
      showSavedCard('Drive save succeeded')
      if (andRetake) setTimeout(() => startCamera(facingMode), 1000)
    })
    flow.abortController = abortController

    try {
      const res = await uploadRequest
      const json = await readUploadResponse(res)
      if (json.success && json.url) {
        scheduleSharedDeviceGalleryCleanup()
        completeSaveFlow(flow, { success: true, url: json.url })
        const photoId = lastGalleryPhotoIdRef.current
        if (photoId) {
          void (async () => {
            const capturedPhoto = await galleryPhotoWriteRef.current
            if (!capturedPhoto || capturedPhoto.id !== photoId) return
            const updates = { savedToDrive: true, driveUrl: json.url }
            const uploadBlob = await uploadBlobPromise
            if (uploadBlob) updates.blob = uploadBlob
            try {
              const updated = await updateGalleryPhoto(photoId, updates)
              if (!updated) return
              galleryDataRevisionRef.current += 1
              if (latestGalleryPhotoIdRef.current === photoId && uploadBlob) {
                setGalleryThumbnailFromBlob(uploadBlob)
              }
            } catch (error) {
              console.warn('The photo was saved to Drive, but its gallery record could not be updated:', error)
            }
          })()
        }
      } else {
        throw new Error(json.error || 'Unknown error')
      }
    } catch (err) {
      completeSaveFlow(flow, { success: false, error: err })
    } finally {
      window.clearTimeout(timeout)
    }
  }

  const openGallery = async () => {
    const requestId = ++galleryRequestRef.current
    setGalleryOpen(true)
    setGalleryLoading(true)
    setGalleryMessage('')
    setSelectedGalleryIndex(null)
    setGalleryConfirmAction(null)
    clearCountdown()
    stopPeekRef.current()
    hideActionVideo()
    hideSavingOverlayNow()
    hideSaluteNow()
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.pause()
      videoRef.current.srcObject = null
    }

    revokeGalleryObjectUrls()
    try {
      await galleryPhotoWriteRef.current
      const records = await listGalleryPhotos()
      if (requestId !== galleryRequestRef.current) return
      const photos = records.slice(0, 30).map(photo => {
        const objectUrl = URL.createObjectURL(photo.blob)
        galleryObjectUrlsRef.current.add(objectUrl)
        return { ...photo, objectUrl }
      })
      setGalleryPhotos(photos)
    } catch (error) {
      if (requestId !== galleryRequestRef.current) return
      console.warn('Unable to open the photo gallery:', error)
      setGalleryMessage('The gallery is unavailable because local photo storage could not be read.')
    } finally {
      if (requestId === galleryRequestRef.current) setGalleryLoading(false)
    }
  }

  const closeGallery = () => {
    galleryRequestRef.current += 1
    setGalleryOpen(false)
    setGalleryLoading(false)
    setGalleryMessage('')
    const galleryUrls = [...galleryObjectUrlsRef.current]
    galleryObjectUrlsRef.current.clear()
    setGalleryPhotos([])
    setSelectedGalleryIndex(null)
    setGalleryConfirmAction(null)
    galleryUrls.forEach(revokeObjectUrlAfterRender)
    startCamera(facingMode).then(() => resumePeekRef.current())
  }

  const requestDeleteGalleryPhoto = photo => {
    setGalleryConfirmAction({
      type: 'delete',
      id: photo.id,
      savedToDrive: photo.savedToDrive,
    })
  }

  const requestClearGallery = () => {
    setGalleryConfirmAction({ type: 'clear' })
  }

  const deleteGalleryEntry = async id => {
    const index = galleryPhotos.findIndex(photo => photo.id === id)
    const photo = galleryPhotos[index]
    if (!photo) return

    try {
      await deleteGalleryPhoto(id)
      galleryDataRevisionRef.current += 1
      galleryObjectUrlsRef.current.delete(photo.objectUrl)
      const remainingPhotos = galleryPhotos.filter(item => item.id !== id)
      setGalleryPhotos(remainingPhotos)
      revokeObjectUrlAfterRender(photo.objectUrl)
      setSelectedGalleryIndex(current => {
        if (current === null) return null
        if (current > index) return current - 1
        if (current === index) {
          return remainingPhotos.length ? Math.min(index, remainingPhotos.length - 1) : null
        }
        return current
      })
      setGalleryMessage('Photo deleted.')
      if (latestGalleryPhotoIdRef.current === id) {
        await refreshLatestGalleryThumbnail()
      }
    } catch (error) {
      console.warn('Unable to delete the photo from the gallery:', error)
      setGalleryMessage('Could not delete this photo. Please try again.')
    }
  }

  const clearGallery = async () => {
    try {
      await clearGalleryPhotos()
      galleryDataRevisionRef.current += 1
      latestGalleryPhotoIdRef.current = null
      lastGalleryPhotoIdRef.current = null
      galleryPhotoWriteRef.current = Promise.resolve(null)
      const galleryUrls = [...galleryObjectUrlsRef.current]
      galleryObjectUrlsRef.current.clear()
      setGalleryPhotos([])
      setSelectedGalleryIndex(null)
      setGalleryThumbnailFromBlob(null)
      galleryUrls.forEach(revokeObjectUrlAfterRender)
      setGalleryMessage('All photos cleared.')
    } catch (error) {
      console.warn('Unable to clear the photo gallery:', error)
      setGalleryMessage('Could not clear the gallery. Please try again.')
    }
  }

  const scheduleSharedDeviceGalleryCleanup = () => {
    if (!SHARED_DEVICE) return
    window.clearTimeout(sharedDeviceCleanupTimeoutRef.current)
    sharedDeviceCleanupTimeoutRef.current = window.setTimeout(() => {
      void clearGallery()
    }, 60000)
  }

  const confirmGalleryAction = async () => {
    const action = galleryConfirmAction
    setGalleryConfirmAction(null)
    if (action?.type === 'delete') await deleteGalleryEntry(action.id)
    else if (action?.type === 'clear') await clearGallery()
  }

  const navigateGallery = delta => {
    setSelectedGalleryIndex(current => {
      if (current === null || galleryPhotos.length === 0) return current
      return Math.max(0, Math.min(galleryPhotos.length - 1, current + delta))
    })
  }

  const downloadGalleryPhoto = photo => {
    const link = document.createElement('a')
    link.href = photo.objectUrl
    link.download = `rcy-photo-${photo.createdAt}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  const shareGalleryPhoto = async photo => {
    const file = new File([photo.blob], `rcy-photo-${photo.createdAt}.png`, {
      type: photo.blob.type || 'image/png',
    })
    if (
      typeof navigator.share !== 'function'
      || typeof navigator.canShare !== 'function'
      || !navigator.canShare({ files: [file] })
    ) {
      setGalleryMessage('Sharing photos is not supported on this device.')
      return
    }
    try {
      await navigator.share({ files: [file], title: 'Photo booth photo' })
    } catch (error) {
      if (error.name !== 'AbortError') {
        console.warn('Unable to share the gallery photo:', error)
        setGalleryMessage('Could not share this photo.')
      }
    }
  }

  const saveGalleryPhotoToDrive = async photo => {
    setGallerySavingPhotoId(photo.id)
    setGalleryMessage('')
    setSavingDanceFailed(false)
    setDancePreloadRequested(true)
    let completionMessage = 'Saved to Drive.'
    let uploadBody
    try {
      const uploadCanvas = await blobToCanvas(photo.blob)
      uploadBody = await createUploadRequestBody(uploadCanvas, photo.council)
    } catch (error) {
      setGallerySavingPhotoId(null)
      setGalleryMessage(`Could not save this photo to Drive: ${error.message}`)
      return
    }

    const abortController = new AbortController()
    const timeout = window.setTimeout(() => abortController.abort(), 120000)
    const uploadRequest = fetch(UPLOAD_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: uploadBody,
      signal: abortController.signal,
    })
    const flow = beginSaveFlow(outcome => {
      setGallerySavingPhotoId(null)
      if (outcome.success) {
        setGalleryMessage(completionMessage)
        showSavedCard('Gallery photo saved to Drive')
      } else {
        const message = outcome.error.name === 'AbortError'
          ? 'Upload timed out after 120 seconds. Please try again.'
          : `Could not save this photo to Drive: ${outcome.error.message}`
        setGalleryMessage(message)
      }
    })
    flow.abortController = abortController
    try {
      const response = await uploadRequest
      const result = await readUploadResponse(response)
      if (!result.success || !result.url) {
        throw new Error(result.error || 'Unknown error')
      }

      const updatedPhoto = {
        ...photo,
        savedToDrive: true,
        driveUrl: result.url,
      }
      setGalleryPhotos(current => current.map(item => (
        item.id === photo.id ? updatedPhoto : item
      )))
      try {
        const updated = await updateGalleryPhoto(photo.id, {
          savedToDrive: true,
          driveUrl: result.url,
        })
        if (!updated) throw new Error('The gallery record no longer exists.')
      } catch (error) {
        console.warn('Photo saved to Drive, but gallery metadata could not be updated:', error)
        completionMessage = 'Saved to Drive, but the saved status could not be stored on this device.'
      }
      scheduleSharedDeviceGalleryCleanup()
      completeSaveFlow(flow, { success: true })
    } catch (error) {
      console.warn('Unable to save the gallery photo to Drive:', error)
      completeSaveFlow(flow, { success: false, error })
    } finally {
      window.clearTimeout(timeout)
    }
  }

  const askConfirm = (type) => {
    hideActionVideo()
    setSavingDanceFailed(false)
    setDancePreloadRequested(true)
    setConfirm(type)
  }
  const cancelConfirm = () => setConfirm(null)
  const confirmSave = () => {
    const andRetake = confirm === 'saveRetake'
    setConfirm(null)
    save(andRetake)
  }

  const tutorialTargetClass = target => (
    step === 'tutorial' && TUTORIAL_STEPS[tutorialStepIndex]?.target === target
      ? ' tutorial-target'
      : ''
  )

  const isFront = facingMode === 'user'
  const cameraTools = phase === 'camera' && (step === 'done' || step === 'tutorial') && (
    <div className="camera-tools" aria-label="Camera tools">
      <button
        type="button"
        className={`tool-button camera-tools-toggle ${cameraToolsVisible ? 'is-active' : ''}${tutorialTargetClass('camera-tools')}`}
        onClick={() => setCameraToolsVisible(visible => !visible)}
        aria-label={cameraToolsVisible ? 'Hide camera controls' : 'Show camera controls'}
        aria-expanded={cameraToolsVisible}
        title={cameraToolsVisible ? 'Hide camera controls' : 'Show camera controls'}
      >
        <Icon name="settings" />
      </button>
      {cameraToolsVisible && (
        <div className="camera-tool-group">
          <button
            className={`tool-button ${flashEnabled ? 'is-active' : ''}${tutorialTargetClass('flash')}`}
            onClick={toggleFlash}
            disabled={!flashSupported}
            aria-label={flashSupported ? `Flash ${flashEnabled ? 'on' : 'off'}` : 'Flash unavailable on this camera'}
            aria-pressed={flashEnabled}
            title={flashSupported ? 'Flash' : 'Flash unavailable'}
          >
            <Icon name="flash" />
          </button>
          <div className="capture-controls">
            <div className="capture-control-wrap timer-control">
              <button
                type="button"
                className={`capture-control-button timer-button ${timerSeconds > 0 ? 'is-active' : ''}${tutorialTargetClass('timer')}`}
                onClick={cycleTimer}
                disabled={countdownActive || photoProcessing}
                aria-label={timerSeconds > 0 ? `Timer: ${timerSeconds} seconds` : 'Timer: Off'}
                aria-pressed={timerSeconds > 0}
              >
                <span className="capture-control-face">{timerSeconds === 0 ? 'Off' : `${timerSeconds}s`}</span>
              </button>
            </div>
            <div className="capture-control-wrap ratio-control">
              <button
                type="button"
                className={`capture-control-button ratio-button is-active${tutorialTargetClass('ratio')}`}
                onClick={cyclePhotoRatio}
                disabled={countdownActive || photoProcessing}
                aria-label={`Aspect ratio: ${selectedRatioLabel}`}
              >
                <span className="capture-control-face">{selectedRatioLabel}</span>
              </button>
            </div>
            <div className="capture-control-wrap grid-control">
              <button
                type="button"
                className={`capture-control-button grid-button ${showPhotoGrid ? 'is-active' : ''}${tutorialTargetClass('grid')}`}
                onClick={() => setShowPhotoGrid(visible => !visible)}
                aria-label={`Photo grid ${showPhotoGrid ? 'on' : 'off'}`}
                aria-pressed={showPhotoGrid}
              >
                <Icon name="grid" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )

  const mediaContent = step !== 'done' && step !== 'tutorial'
    ? null
    : phase === 'camera'
      ? (
        <>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={event => {
              const video = event.currentTarget
              const size = { width: video.videoWidth, height: video.videoHeight }
              const track = video.srcObject?.getVideoTracks?.()[0]
              setCameraSize(size)
              console.log('Camera stream dimensions:', `${size.width}x${size.height}`, {
                facingMode,
                settings: track?.getSettings?.(),
              })
            }}
            className={`video ${isFront ? 'mirror' : ''}`}
            style={{ width: '100%', height: '100%' }}
          />
          {showPhotoGrid && (
            <div className="camera-grid-overlay" aria-hidden="true">
              <span className="camera-grid-line camera-grid-line-vertical camera-grid-line-first" />
              <span className="camera-grid-line camera-grid-line-vertical camera-grid-line-second" />
              <span className="camera-grid-line camera-grid-line-horizontal camera-grid-line-first" />
              <span className="camera-grid-line camera-grid-line-horizontal camera-grid-line-second" />
            </div>
          )}
          {countdownValue !== null && (
            <div className="countdown-overlay" aria-live="assertive" aria-atomic="true">
              <span key={countdownValue} className="countdown-number">
                {countdownValue}
              </span>
            </div>
          )}
        </>
      )
      : previewSrc && (
        <>
          <img
            src={previewSrc}
            alt="Preview"
            className="preview"
            style={{ width: '100%', height: '100%' }}
          />
        </>
      )

  const bottomControls = step !== 'done' && step !== 'tutorial'
    ? null
    : phase === 'camera'
    ? (
      <div className="camera-control-layout">
        <div className="shutter-row">
          <button
            type="button"
            className={`shutter-thumbnail${tutorialTargetClass('gallery')}`}
            onClick={openGallery}
            disabled={!galleryThumbnailUrl}
            aria-label={galleryThumbnailUrl ? 'Open photo gallery' : 'No photos in gallery'}
            title={galleryThumbnailUrl ? 'Open photo gallery' : 'No photos in gallery'}
          >
            {galleryThumbnailUrl && <img src={galleryThumbnailUrl} alt="" />}
          </button>
          <button
            type="button"
            className={`shutter-button${tutorialTargetClass('shutter')}`}
            onClick={handleShutterClick}
            disabled={photoProcessing}
            aria-label={countdownActive ? 'Cancel countdown' : 'Capture photo'}
            title={countdownActive ? 'Cancel countdown' : 'Capture photo'}
          >
            <Icon name="camera" />
          </button>
          <div className="template-shutter-control">
            <button
              type="button"
              className={`capture-control-button template-control-button ${useTemplate ? 'is-active' : ''}${tutorialTargetClass('template')}`}
              onClick={toggleTemplate}
              disabled={countdownActive || photoProcessing}
              aria-label={`Use template: ${useTemplate ? 'on' : 'off'}`}
              aria-pressed={useTemplate}
            >
              <Icon name={useTemplate ? 'template' : 'template-off'} />
            </button>
            <span className="template-control-state">{useTemplate ? 'On' : 'Off'}</span>
          </div>
          <button
            type="button"
            className={`switch-camera-button${tutorialTargetClass('switch-camera')}`}
            onClick={flipCamera}
            disabled={photoProcessing}
            aria-label="Switch camera"
            title="Switch camera"
          >
            <Icon name="flip" />
          </button>
        </div>
      </div>
    )
    : (
      <div className={`result-controls ${phase === 'done' ? 'is-done' : ''}`}>
        {phase === 'done'
          ? (
            <div className="result-done-row">
              <button
                type="button"
                className="shutter-thumbnail"
                onClick={openGallery}
                disabled={!galleryThumbnailUrl}
                aria-label={galleryThumbnailUrl ? 'View recent photos' : 'No photos in gallery'}
                title={galleryThumbnailUrl ? 'View recent photos' : 'No photos in gallery'}
              >
                {galleryThumbnailUrl && <img src={galleryThumbnailUrl} alt="" />}
              </button>
              <button className="shutter-button" onClick={retake} aria-label="Take another photo" title="Take another photo">
                <Icon name="camera" />
              </button>
              {driveUrl ? (
                <div className="result-save-drive">
                  <a
                    className="drive-open-button"
                    href={driveUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Open saved photo in Google Drive"
                    title="Open in Google Drive"
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                      <path fill="#00832d" d="M7.8 2h8.4L8.4 15.7H0z" />
                      <path fill="#ffba00" d="M16.2 2 24 15.7h-7.8L8.4 2h7.8z" />
                      <path fill="#0066da" d="M0 15.7h16.2l-3.6 6.3H3.6z" />
                    </svg>
                  </a>
                </div>
              ) : (
                <span aria-hidden="true" />
              )}
            </div>
          )
          : (
            <div className="preview-actions">
              <button className="action-button secondary" onClick={retake} disabled={phase === 'uploading'} aria-label="Retake photo">
                <Icon name="retake" />
              </button>
              <button className="action-button primary" onClick={() => askConfirm('save')} disabled={phase === 'uploading'} aria-label="Save photo">
                <Icon name="save" />
              </button>
            </div>
          )}
      </div>
    )

  const statusContent = status && phase !== 'done' && (
    <div className="status" role="status" aria-live="polite">
      {phase === 'uploading' && <span className="spinner" />}
      <span>{status}</span>
    </div>
  )

  return (
    <BoothLayout
      cameraTools={cameraTools}
      mediaBoxRef={cameraStageRef}
      mediaBoxStyle={cameraScreen || resultScreen ? boothLayoutMetrics.mediaBoxStyle : { display: 'none' }}
      topSpacerMinHeight={boothLayoutMetrics.topSpacerMinHeight}
      cameraScreen={cameraScreen}
      tutorialScreen={step === 'tutorial'}
      photoRatio={photoRatio}
      resultScreen={resultScreen}
      mediaContent={mediaContent}
      bottomControls={bottomControls}
      cameraControlsStyle={boothLayoutMetrics.cameraControlsStyle}
      statusContent={statusContent}
      overlays={(
        <>
          {galleryOpen && (
            <PhotoGallery
              photos={galleryPhotos}
              loading={galleryLoading}
              message={galleryMessage}
              selectedIndex={selectedGalleryIndex}
              onSelect={setSelectedGalleryIndex}
              onNavigate={navigateGallery}
              onClose={closeGallery}
              onSave={saveGalleryPhotoToDrive}
              onDownload={downloadGalleryPhoto}
              onShare={shareGalleryPhoto}
              onDelete={requestDeleteGalleryPhoto}
              onClear={requestClearGallery}
              savingPhotoId={gallerySavingPhotoId}
              confirmAction={galleryConfirmAction}
              onCancelConfirm={() => setGalleryConfirmAction(null)}
              onConfirm={confirmGalleryAction}
              reducedMotion={reducedMotion}
            />
          )}
          {step === 'welcome' && <WelcomeModal onNext={handleWelcomeNext} />}
          {step === 'tnc' && <TermsModal onAccept={acceptTnc} />}
          {step === 'tutorial' && (
            <TutorialModal
              onFinish={finishTutorial}
              stepIndex={tutorialStepIndex}
              onStepChange={setTutorialStepIndex}
            />
          )}
          {confirm && (
            <div className="modal-overlay">
              <div className="modal">
                <img src={previewSrc} alt="Preview" className="modal-preview" />
                <p>Are you sure you want to save this photo to Drive?</p>
                <div className="modal-btns">
                  <button
                    className="btn orange"
                    onClick={cancelConfirm}
                    aria-label="No, retake photo"
                  >
                    No, Retake
                  </button>
                  <button
                    className="btn green"
                    onClick={confirmSave}
                    aria-label="Yes, save photo to Drive"
                  >
                    Yes, Save
                  </button>
                </div>
              </div>
            </div>
          )}
          <div
            className={`saved-card-overlay ${saluteVisible ? 'is-visible' : 'hidden'} ${saluteFading ? 'is-fading' : ''}`}
            onClick={dismissSalute}
            aria-hidden={!saluteVisible}
          >
            <div className="saved-card" role="dialog" aria-modal="true" aria-label="Salamat Red Cross Fam">
              <video
                ref={saluteVideoRef}
                className={`butid-salute ${(reducedMotion && !isSaluteTest) || saluteVideoFailed ? 'hidden' : ''}`}
                src={withPlayableButidFallback(butidSaluteSrc, 1)}
                muted
                playsInline
                preload="auto"
                aria-hidden="true"
                onEnded={dismissSalute}
                onError={handleSaluteError}
              />
              <p>Salamat Red Cross Fam!</p>
            </div>
          </div>
          <div
            className={`saving-overlay${savingOverlayVisible ? ' is-visible' : ''}${savingOverlayFading ? ' is-fading' : ''}`}
            aria-hidden={!savingOverlayVisible}
            aria-busy={savingOverlayVisible}
          >
            <div className="saving-overlay-content" role="status" aria-live="polite">
              {reducedMotion
                ? <img className="saving-dance-still" src={butidStill} alt="" />
                : (
                  <video
                    ref={savingDanceVideoRef}
                    className={`saving-dance-video${savingDanceFailed ? ' hidden' : ''}`}
                    src={butidDanceSrc}
                    poster={butidStill}
                    autoPlay={savingOverlayVisible && !savingDanceFailed}
                    loop
                    muted
                    playsInline
                    preload={dancePreloadRequested ? 'auto' : 'none'}
                    aria-hidden="true"
                    onCanPlay={() => setSavingDanceFailed(false)}
                    onError={() => setSavingDanceFailed(true)}
                  />
                )}
              <p>
                {savingStillTaking
                  ? 'Still saving… please keep this page open'
                  : (
                    <>
                      Saving your photo
                      <span className="saving-dots" aria-hidden="true"><i /><i /><i /></span>
                    </>
                  )}
              </p>
            </div>
          </div>
          <canvas ref={canvasRef} className="visually-hidden" />
          {step === 'done' && (
            <div className="butid-peek-layer" aria-hidden="true">
              <video
                ref={element => { butidPeekRefs.current[0] = element }}
                id="butidPeekOne"
                className="butid-peek"
                muted
                playsInline
                preload="auto"
              />
              <video
                ref={element => { butidPeekRefs.current[1] = element }}
                id="butidPeekTwo"
                className="butid-peek"
                muted
                playsInline
                preload="auto"
              />
            </div>
          )}
          {step === 'done' && (
            <video
              ref={actionVideoRef}
              id="butidAction"
              className="butid-action"
              muted
              playsInline
              preload="auto"
              aria-hidden="true"
              onCanPlay={handleActionLoadedData}
              onPlaying={handleActionPlaying}
              onEnded={handleActionEnded}
              onError={handleActionError}
            />
          )}
          {step === 'done' && (
            <video
              ref={spinVideoRef}
              id="butidHappySpin"
              className="butid-action butid-spin"
              muted
              playsInline
              preload="auto"
              aria-hidden="true"
              onPlaying={handleSpinPlaying}
              onEnded={handleSpinEnded}
              onError={handleSpinError}
            />
          )}
          {step === 'done' && (
            <video
              ref={jumpVideoRef}
              id="butidJump"
              className="butid-action butid-jump"
              muted
              playsInline
              preload="auto"
              aria-hidden="true"
              onPlaying={handleJumpPlaying}
              onEnded={handleJumpEnded}
              onError={handleJumpError}
            />
          )}
          {step === 'done' && (
            <img
              ref={actionImageRef}
              id="butidActionWebp"
              className="butid-action butid-action-image"
              alt=""
              aria-hidden="true"
              onLoad={handleActionImageLoaded}
              onError={handleActionImageError}
            />
          )}
          {step === 'done' && (
            <img
              ref={spinImageRef}
              id="butidHappySpinWebp"
              className="butid-action butid-action-image butid-spin"
              alt=""
              aria-hidden="true"
              onLoad={handleSpinImageLoaded}
              onError={handleSpinImageError}
            />
          )}
        </>
      )}
      cameraScreen={cameraScreen}
      photoRatio={photoRatio}
    />
  )
}
