// Run: node --test scripts/passcode.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'

const store = new Map()
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
const { forgetPasscode, getPasscode, savePasscode, tryStoredPasscode } = await import('../src/lib/passcode.ts')

beforeEach(() => store.clear())

test('nothing saved: ask', async () => {
  assert.equal(await tryStoredPasscode(async () => true), false)
})

test('a saved passcode that still works is not asked again', async () => {
  savePasscode('letmein')
  assert.equal(await tryStoredPasscode(async (p) => p === 'letmein'), true)
})

test('a changed passcode is forgotten, so it is asked again', async () => {
  savePasscode('old')
  assert.equal(await tryStoredPasscode(async () => false), false)
  assert.equal(getPasscode(), '')
})

test('a network error keeps the saved passcode', async () => {
  savePasscode('letmein')
  assert.equal(await tryStoredPasscode(async () => Promise.reject(new Error('offline'))), false)
  assert.equal(getPasscode(), 'letmein')
})

test('locking forgets it', () => {
  savePasscode('letmein')
  forgetPasscode()
  assert.equal(getPasscode(), '')
})
