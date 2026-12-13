import { getBlob, ref as storageRef } from 'firebase/storage'
import { storage } from './firebase'
import { createImageCache } from './imageCache'

export const imagesCache = createImageCache(path => getBlob(storageRef(storage, path)))
