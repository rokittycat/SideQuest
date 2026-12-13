// Stands in for the vendored lib/partnerApi.ts inside vendored code (vite.config.ts, questlineSeam): the partner
// API follows the fan app's run-time mode, so Local mode never calls the live project (verifier P1-5).
export { usePolled } from '@vendor/lib/partnerApi'
export { profiles as partner } from '../onboarding/profiles'
