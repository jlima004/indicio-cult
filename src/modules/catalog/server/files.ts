import 'server-only'
import { fstatSync, readSync } from 'node:fs'
import { createHash } from 'node:crypto'
import type { Piece } from '../domain/schema'

function bytes(fd: number, limit: number) {
  const file = fstatSync(fd)
  if (!file.isFile() || !file.size || file.size > limit) throw Error()
  const data = Buffer.alloc(file.size)
  if (readSync(fd, data, 0, file.size, 0) !== file.size) throw Error()
  return data
}
export function load() {
  const data = bytes(3, 1024 * 1024)
  try {
    return JSON.parse(data.toString())
  } catch {
    return null
  }
}

type Asset = {
  id: string
  name: string
  slug: string
  collectionId: string
  color: string
  origin: string
  alt: string
  bytes: number
  sha256: string
  fd: number
}
export function assetFor(piece: Piece): Asset | undefined {
  const assets: Asset[] = JSON.parse(bytes(6, 65536).toString())
  const color = piece.colors[0]
  return assets.find(
    (a) =>
      a.id === piece.id &&
      a.name === piece.name &&
      a.slug === piece.slug &&
      a.collectionId === piece.collectionId &&
      piece.colors.length === 1 &&
      a.color === color?.color &&
      a.origin === color.primary?.origin,
  )
}
export function photo(piece: Piece) {
  const asset = assetFor(piece)
  return asset ? { url: '/pecas/midia.png?peca=' + piece.slug, alt: asset.alt } : null
}
export function png(asset: Asset) {
  const data = bytes(asset.fd, asset.bytes)
  if (
    data.length !== asset.bytes ||
    createHash('sha256').update(data).digest('hex') !== asset.sha256
  )
    return null
  return new Uint8Array(data)
}
