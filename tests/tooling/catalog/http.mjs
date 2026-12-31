import assert from 'node:assert/strict'
import { request } from 'node:http'
import { site } from './process.mjs'

export const cookie = 'sb-127-auth-token=synthetic; CATALOG_LOCAL=1'
export const paths = ['/pecas', '/pecas/anatomia-do-vazio', '/busca?q=biblioteca']
export function check(path, status = 200, headers = {}, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = request(site + path, { method, headers: { cookie, ...headers } }, (res) => {
      let text = ''
      res.on('data', (data) => {
        text += data
      })
      res.on('end', () => {
        try {
          assert.equal(res.statusCode, status, path + ' ' + res.statusCode)
          assert.equal(res.headers['cache-control'], 'no-store')
          assert.equal(res.headers['x-robots-tag'], 'noindex, nofollow')
          assert.equal(res.headers['set-cookie'], undefined)
          assert.doesNotMatch(
            text,
            /c1-|variants|guide|primary|ci-unused|\/tmp\/|portfolio\.json|c2-probe|SUPABASE/i,
          )
          if (method === 'HEAD' || status === 405) assert.equal(text, '')
          if (status === 404 && !path.includes('/inexistente')) assert.equal(text, '')
          resolve(text ? JSON.parse(text) : null)
        } catch (error) {
          reject(error)
        }
      })
    })
    req.on('error', reject)
    req.setTimeout(10000, () => req.destroy(Error('timeout')))
    req.end()
  })
}
export async function closed() {
  for (const path of [
    ...paths,
    '/pecas/midia.png?peca=perfil-solar',
    '/pecas/mais.json',
    '/busca?suggest=bi',
    '/pecas.rsc',
    '/busca.rsc',
    '/pecas/teste.rsc',
    '/pecas?CATALOG_LOCAL=1&mode=local-test',
  ]) {
    await check(path, 404, { 'x-catalog-local': '1', rsc: '1' })
  }
  for (const path of paths) await check(path, 404)
  await check('/pecas', 404, {}, 'POST')
  await check('/pecas', 404, {}, 'HEAD')
}
