import { createHash } from 'node:crypto'
import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'
import { join, isAbsolute } from 'node:path'
import assert from 'node:assert/strict'

function open(path, max) {
  assert.equal(realpathSync(path), path)
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const file = fstatSync(fd)
    assert.ok(file.isFile() && file.size > 0 && file.size <= max)
    const data = readFileSync(fd)
    assert.equal(data.length, file.size)
    return { fd, data, sha: createHash('sha256').update(data).digest('hex') }
  } catch (error) {
    closeSync(fd)
    throw error
  }
}

function manifest(root) {
  assert.ok(isAbsolute(root))
  const { fd, sha, data } = open(join(root, 'manifest.json'), 65536)
  try {
    assert.equal(sha, '708eb0181d2119460d8200ccc7b51306dcc5254c0542f84fecef8e343de80e39')
    return JSON.parse(data).assets
  } finally {
    closeSync(fd)
  }
}

export function attach(root, index, fds) {
  const assets = []
  if (root) {
    let entries = []
    try {
      entries = manifest(root)
    } catch {
      console.warn('Manifesto indisponível')
    }
    for (const a of entries) {
      try {
        assert.match(a.file, /^IC-0[01]\d\.png$/)
        const { fd, sha } = open(join(root, 'media', a.file), a.bytes)
        if (sha !== a.sha256) {
          closeSync(fd)
          throw Error()
        }
        const { id, name, slug, collectionId, color, origin, alt, bytes, sha256 } = a
        assets.push({
          id,
          name,
          slug,
          collectionId,
          color,
          origin,
          alt,
          bytes,
          sha256,
          fd: 7 + assets.length,
        })
        fds.push(fd)
      } catch {
        console.warn('Mídia indisponível', a.id)
      }
    }
  }
  writeFileSync(index, JSON.stringify(assets), { mode: 0o600 })
  return assets.length
}
