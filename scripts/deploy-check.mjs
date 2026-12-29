// 用法：deploy-check.mjs <seed|verify> <站点地址> <状态文件>
// seed 创建账号、简历、头像和分享并记录内容；verify 确认站点上的内容与记录完全一致。
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'

const [mode, base, stateFile] = process.argv.slice(2)
const login = { email: 'drill@hershucv.test', password: 'deploy drill password' }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
let cookie = ''

async function call(method, path, body) {
  const form = body instanceof FormData
  const response = await fetch(base + path, {
    method,
    headers: { origin: base, cookie, ...(body && !form && { 'content-type': 'application/json' }) },
    body: form ? body : body && JSON.stringify(body)
  })
  assert.ok(response.ok, `${method} ${path} 返回 ${response.status}`)
  return response
}
const json = async (...args) => (await call(...args)).json()
const cookieOf = response => response.headers.getSetCookie().map(item => item.split(';')[0]).join('; ')

async function snapshot({ resumeId, assetUrl, token }) {
  return {
    resume: (await json('GET', `/api/resumes/${resumeId}`)).resume,
    share: await json('GET', `/api/share/${token}`),
    avatar: Buffer.from(await (await call('GET', assetUrl)).arrayBuffer()).toString('base64')
  }
}

if (mode === 'seed') {
  cookie = cookieOf(await call('POST', '/api/auth/sign-up/email', { ...login, name: '演练' }))
  const form = new FormData()
  form.append('file', new Blob([PNG], { type: 'image/png' }), 'avatar.png')
  const { asset } = await json('POST', '/api/assets', form)
  const { resume } = await json('POST', '/api/resumes', { title: '演练简历' })
  const basic = resume.document.modules.find(module => module.type === 'basic').items[0]
  Object.assign(basic, { name: { zh: '张三🌟', en: 'San Zhang' }, avatarAssetId: asset.id })
  await call('PUT', `/api/resumes/${resume.id}`, { document: resume.document, revision: resume.revision })
  const { share } = await json('PUT', `/api/resumes/${resume.id}/share`, {})
  const ids = { resumeId: resume.id, assetUrl: asset.url, token: share.token }
  writeFileSync(stateFile, JSON.stringify({ cookie, ids, expected: await snapshot(ids) }))
  console.log('已写入演练数据')
} else {
  const state = JSON.parse(readFileSync(stateFile, 'utf8'))
  cookie = state.cookie
  assert.deepEqual(await snapshot(state.ids), state.expected)
  cookie = ''
  await call('POST', '/api/auth/sign-in/email', login)
  console.log('内容一致：原会话、简历、头像、分享链接和密码登录均有效')
}
