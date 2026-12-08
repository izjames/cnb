const DATABASE_NAME = 'rcy-photo-gallery'
const STORE_NAME = 'photos'
const DATABASE_VERSION = 1
const MAX_PHOTOS = 30

let databasePromise

function openDatabase() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this browser.'))
  }
  if (databasePromise) return databasePromise

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => {
      const database = request.result
      database.onversionchange = () => {
        database.close()
        databasePromise = null
      }
      resolve(database)
    }
    request.onerror = () => reject(request.error || new Error('Could not open the photo gallery database.'))
    request.onblocked = () => reject(new Error('The photo gallery database is blocked by another tab.'))
  }).catch(error => {
    databasePromise = null
    throw error
  })

  return databasePromise
}

function transactionError(transaction) {
  return transaction.error || new Error('The photo gallery database transaction failed.')
}

export async function listGalleryPhotos() {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const request = transaction.objectStore(STORE_NAME).getAll()
    let photos = []

    request.onsuccess = () => {
      photos = request.result.sort((a, b) => b.createdAt - a.createdAt)
    }
    transaction.oncomplete = () => resolve(photos)
    transaction.onerror = () => reject(transactionError(transaction))
    transaction.onabort = () => reject(transactionError(transaction))
  })
}

export async function addGalleryPhoto(photo) {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.getAll()

    request.onsuccess = () => {
      const existing = request.result.sort((a, b) => a.createdAt - b.createdAt)
      const removeCount = Math.max(0, existing.length + 1 - MAX_PHOTOS)
      existing.slice(0, removeCount).forEach(item => store.delete(item.id))
      store.put(photo)
    }
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transactionError(transaction))
    transaction.onabort = () => reject(transactionError(transaction))
  })
}

export async function updateGalleryPhoto(id, updates) {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.get(id)
    let updated = false

    request.onsuccess = () => {
      if (!request.result) return
      store.put({ ...request.result, ...updates })
      updated = true
    }
    transaction.oncomplete = () => resolve(updated)
    transaction.onerror = () => reject(transactionError(transaction))
    transaction.onabort = () => reject(transactionError(transaction))
  })
}

export async function deleteGalleryPhoto(id) {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).delete(id)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transactionError(transaction))
    transaction.onabort = () => reject(transactionError(transaction))
  })
}

export async function clearGalleryPhotos() {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).clear()
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transactionError(transaction))
    transaction.onabort = () => reject(transactionError(transaction))
  })
}
