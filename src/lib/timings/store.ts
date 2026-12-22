import { cleanDay, cleanRecord, localDay, type TimingData, type TimingDay, type TimingRecord } from './record'

/**
 * Where the timings are kept: IndexedDB in the WebView's own profile. It needs no command or permission of the app,
 * and stays apart from the read cache, whose lock is part of what is timed.
 */

export const MAX_RECORDS = 5000
/** As long as the read cache keeps an answer. */
export const RETENTION_MS = 30 * 24 * 60 * 60_000

const DATABASE = 'gitlab-desktop-timings'
const RECORDS = 'records'
const DAYS = 'days'

let database: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(RECORDS, { autoIncrement: true }).createIndex('at', 'at')
      request.result.createObjectStore(DAYS, { keyPath: ['day', 'screen'] })
    }
    request.onsuccess = () => {
      const opened = request.result
      const forget = () => { opened.close(); database = null }
      opened.onversionchange = forget
      opened.onclose = forget
      resolve(opened)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('blocked'))
  }).catch((error: unknown) => { database = null; throw error })
  return database
}

function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

/** Adds records and what the days gained since the last call, and removes the oldest records over the limit. */
export async function appendTimings(records: readonly TimingRecord[], days: readonly TimingDay[]): Promise<void> {
  // The last writes may be lost when the PC stops; nothing else depends on them.
  const transaction = (await open()).transaction([RECORDS, DAYS], 'readwrite', { durability: 'relaxed' })
  const done = finished(transaction)
  const kept = transaction.objectStore(RECORDS)
  for (const record of records) {
    const clean = cleanRecord(record)
    if (clean) kept.add(clean)
  }
  const perDay = transaction.objectStore(DAYS)
  for (const day of days) {
    const gained = cleanDay(day)
    if (!gained) continue
    const before = perDay.get([gained.day, gained.screen])
    before.onsuccess = () => {
      const sum = cleanDay(before.result)
      perDay.put(sum ? {
        ...gained,
        abandoned: sum.abandoned + gained.abandoned,
        blocking: sum.blocking + gained.blocking,
        frames: sum.frames + gained.frames,
        interactions: sum.interactions + gained.interactions,
        longest: Math.max(sum.longest, gained.longest),
      } : gained)
    }
  }
  const count = kept.count()
  count.onsuccess = () => {
    const excess = count.result - MAX_RECORDS
    if (excess <= 0) return
    // Keys only grow, so the lowest are the oldest.
    const oldest = kept.getAllKeys(null, excess)
    oldest.onsuccess = () => { kept.delete(IDBKeyRange.upperBound(oldest.result[excess - 1])) }
  }
  await done
}

/** Removes what is older than the retention. */
export async function pruneTimings(now = Date.now()): Promise<void> {
  const transaction = (await open()).transaction([RECORDS, DAYS], 'readwrite', { durability: 'relaxed' })
  const done = finished(transaction)
  const cutoff = now - RETENTION_MS
  const old = transaction.objectStore(RECORDS).index('at').openCursor(IDBKeyRange.upperBound(cutoff, true))
  old.onsuccess = () => {
    if (!old.result) return
    old.result.delete()
    old.result.continue()
  }
  transaction.objectStore(DAYS).delete(IDBKeyRange.upperBound([localDay(cutoff)], true))
  await done
}

export async function loadTimings(): Promise<TimingData> {
  const transaction = (await open()).transaction([RECORDS, DAYS], 'readonly')
  const done = finished(transaction)
  const records = transaction.objectStore(RECORDS).getAll()
  const days = transaction.objectStore(DAYS).getAll()
  await done
  return {
    days: days.result.map(cleanDay).filter((day) => day !== null),
    records: records.result.map(cleanRecord).filter((record) => record !== null),
  }
}

export async function removeTimings(): Promise<void> {
  const transaction = (await open()).transaction([RECORDS, DAYS], 'readwrite')
  const done = finished(transaction)
  transaction.objectStore(RECORDS).clear()
  transaction.objectStore(DAYS).clear()
  await done
}
