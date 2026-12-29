import { spawn } from 'node:child_process'
import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { openDatabase } from '../server/database/client'
import { appSetting } from '../server/database/schema'

const directories: string[] = []
const temporary = async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hershucv-persist-'))
  directories.push(directory)
  return directory
}

afterEach(async () => {
  for (const directory of directories.splice(0)) await rm(directory, { recursive: true, force: true, maxRetries: 5 })
})

const open = async (dataDir: string) => {
  const database = await openDatabase({ kind: 'pglite', dataDir })
  await database.migrate('drizzle')
  return database
}

it('正常关闭后重开，数据保留', async () => {
  const dataDir = join(await temporary(), 'pglite')
  let database = await open(dataDir)
  await database.orm.insert(appSetting).values({ key: 'a', value: '保留' })
  await database.close()
  database = await open(dataDir)
  expect(await database.orm.select().from(appSetting)).toMatchObject([{ key: 'a', value: '保留' }])
  await database.close()
})

it('停止服务后复制目录即可备份，并可恢复到新目录', async () => {
  const root = await temporary()
  let database = await open(join(root, 'pglite'))
  await database.orm.insert(appSetting).values({ key: 'a', value: 1 })
  await database.close()
  await cp(join(root, 'pglite'), join(root, 'backup'), { recursive: true })

  database = await open(join(root, 'pglite'))
  await database.orm.insert(appSetting).values({ key: 'after-backup', value: 2 })
  await database.close()

  database = await open(join(root, 'backup'))
  expect((await database.orm.select().from(appSetting)).map(row => row.key)).toEqual(['a'])
  await database.close()
})

it('进程被强制终止后，已确认的写入仍在', async () => {
  const dataDir = join(await temporary(), 'pglite')
  await (await open(dataDir)).close()

  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    import { PGlite } from '@electric-sql/pglite'
    const db = await PGlite.create(process.argv[1])
    for (let i = 0; ; i++) {
      await db.query('insert into app_setting (key, value) values ($1, $2)', ['k' + i, i])
      process.stdout.write(i + '\\n')
    }
  `, dataDir], { stdio: ['ignore', 'pipe', 'inherit'] })
  let output = ''
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject)
    child.stdout.on('data', (chunk) => {
      output += chunk
      if (output.split('\n').length > 200) child.kill('SIGKILL')
    })
    child.once('close', () => resolve())
  })
  const confirmed = output.split('\n').slice(0, -1).length
  expect(confirmed).toBeGreaterThanOrEqual(200)

  const database = await open(dataDir)
  expect((await database.orm.select().from(appSetting)).length).toBeGreaterThanOrEqual(confirmed)
  await database.close()
})
