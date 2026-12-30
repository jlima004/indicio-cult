// Intercepta TCP do Node antes de o servidor carregar, inclusive fetch/Undici.
import { Socket } from 'node:net'
import { appendFileSync } from 'node:fs'
let control = true
Socket.prototype.connect = function () {
  appendFileSync(5, control ? 'control\n' : 'blocked\n')
  throw new Error('TCP denied')
}
try {
  new Socket().connect(1, '127.0.0.1')
} catch {
  control = false
}
