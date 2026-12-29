// 验证旧版 PGlite 数据目录能否被当前版本直接打开；不能时验证 pg_dump 迁移路径。
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const versions = process.argv.slice(2)
if (!versions.length) versions.push('0.6.0', '0.5.17', '0.3.15')

/** pglite-tools 各版本把配套的 pglite 声明为 peerDependency，从新到旧找到匹配项。 */
function findTools(pgliteVersion, candidates) {
  for (const candidate of candidates.filter(v => !v.includes('-')).reverse()) {
    const peer = execFileSync(`npm view @electric-sql/pglite-tools@${candidate} peerDependencies --json`, { shell: true, encoding: 'utf8' })
    if (peer.trim() && JSON.parse(peer)['@electric-sql/pglite'] === pgliteVersion) return candidate
  }
  throw new Error(`没有与 PGlite ${pgliteVersion} 配套的 pglite-tools`)
}

const root = mkdtempSync(join(tmpdir(), 'hershucv-upgrade-'))
let failed = false
try {
  for (const version of versions) {
    const home = join(root, version)
    mkdirSync(home)
    writeFileSync(join(home, 'package.json'), '{"private":true}')
    // Windows 上 npm 是 .cmd，需要经 shell 启动；参数仅为版本号
    if (!/^[\w.-]+$/.test(version)) throw new Error(`非法版本号：${version}`)
    const tools = execFileSync('npm view @electric-sql/pglite-tools versions peerDependencies --json', { shell: true, encoding: 'utf8' })
    const toolsVersion = findTools(version, JSON.parse(tools).versions)
    execFileSync(`npm install --no-audit --no-fund --silent @electric-sql/pglite@${version} @electric-sql/pglite-tools@${toolsVersion}`, { cwd: home, shell: true, stdio: 'inherit' })
    const entry = createRequire(join(home, 'package.json')).resolve('@electric-sql/pglite')
    const dataDir = join(home, 'data')
    // 旧版本在独立进程写入，避免两份 WASM 相互影响
    const oldServer = execFileSync(process.execPath, ['--input-type=module', '-e', `
      const m = await import(${JSON.stringify(pathToFileURL(entry).href)})
      const db = await (m.PGlite ?? m.default.PGlite).create(${JSON.stringify(dataDir)})
      await db.exec("create table t (id int primary key, body jsonb); insert into t select i, jsonb_build_object('名称', i) from generate_series(1, 500) i")
      console.log((await db.query('show server_version')).rows[0].server_version)
      await db.close()
    `], { encoding: 'utf8' }).trim()

    try {
      const db = await PGlite.create(dataDir)
      const { rows } = await db.query('select count(*)::int as count from t where body ? $1', ['名称'])
      const { rows: [current] } = await db.query('show server_version')
      await db.close()
      if (rows[0].count !== 500) throw new Error(`行数不符：${rows[0].count}`)
      console.log(`PASS ${version} (PG ${oldServer}) -> 当前 (PG ${current.server_version})：可直接打开`)
    } catch (error) {
      console.log(`INFO ${version} (PG ${oldServer})：不能直接打开：${String(error.message).split('\n')[0]}`)
      try {
        // 用旧版本导出 SQL，再导入当前版本的新目录
        const dumpFile = join(home, 'dump.sql')
        const toolsEntry = createRequire(join(home, 'package.json')).resolve('@electric-sql/pglite-tools/pg_dump')
        execFileSync(process.execPath, ['--input-type=module', '-e', `
          import { writeFileSync } from 'node:fs'
          const m = await import(${JSON.stringify(pathToFileURL(entry).href)})
          const t = await import(${JSON.stringify(pathToFileURL(toolsEntry).href)})
          const db = await (m.PGlite ?? m.default.PGlite).create(${JSON.stringify(dataDir)})
          const file = await (t.pgDump ?? t.default.pgDump)({ pg: db })
          writeFileSync(${JSON.stringify(dumpFile)}, await file.text())
          await db.close()
        `], { stdio: 'inherit' })
        const db = await PGlite.create(join(home, 'restored'))
        await db.exec(readFileSync(dumpFile, 'utf8'))
        const { rows } = await db.query('select count(*)::int as count from public.t where body ? $1', ['名称'])
        await db.close()
        if (rows[0].count !== 500) throw new Error(`行数不符：${rows[0].count}`)
        console.log(`PASS ${version} -> 当前：pg_dump 导出后导入成功`)
      } catch (dumpError) {
        failed = true
        console.log(`FAIL ${version}：pg_dump 迁移失败：${String(dumpError.message).split('\n')[0]}`)
      }
    }
  }
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
}
process.exitCode = failed ? 1 : 0
