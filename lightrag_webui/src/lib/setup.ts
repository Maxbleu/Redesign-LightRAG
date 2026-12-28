/** Los primeros pasos solo se abren solos una vez por pestaña. */
import { tab } from './storage'

const SKIPPED = 'GR-SETUP-SKIPPED'

export const setupSkipped = () => tab.get(SKIPPED) !== null

export const skipSetup = () => tab.set(SKIPPED, '1')
