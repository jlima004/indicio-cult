import 'server-only'
import { catalogAllowed } from './access'
import { openCatalog } from './synthetic'

export function readLocal(headers: Headers, load: () => unknown) {
  if (!catalogAllowed(headers)) return { status: 'disabled' } as const
  return openCatalog({ mode: 'local-test' }, load)
}
