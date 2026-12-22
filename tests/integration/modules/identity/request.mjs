// Only the Next request cookie store is supplied by the harness.
import { AsyncLocalStorage } from 'node:async_hooks'
export const requests = new AsyncLocalStorage()
export async function cookies() {
  return requests.getStore()
}
