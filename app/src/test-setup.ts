import 'fake-indexeddb/auto'
import { configure } from '@testing-library/react'

// waitFor / findBy give up after 1 s by default. On a loaded machine (the final build and deploy run on a busy laptop)
// a slow render can take longer; testTimeout (vite.config.ts) is 30 s but doesn't cover these waits. Only slow waits
// wait longer; every assertion is unchanged.
configure({ asyncUtilTimeout: 5000 })
