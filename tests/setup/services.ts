import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestProject } from 'vitest/node'

declare module 'vitest' {
  export interface ProvidedContext {
    postgresUrl: string
    s3: Record<string, string>
  }
}

function freePort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number }
      server.close(() => resolve(port))
    })
  })
}

/** CI 用 TEST_* 指向真实的 PostgreSQL / MinIO；本机未设置时临时启动。 */
export default async function setup(project: TestProject) {
  const cleanups: (() => Promise<unknown>)[] = []
  const teardown = async () => {
    for (const cleanup of cleanups.reverse()) await cleanup()
  }

  try {
    let postgresUrl = process.env.TEST_DATABASE_URL
    if (!postgresUrl) {
      const { default: EmbeddedPostgres } = await import('embedded-postgres')
      const databaseDir = await mkdtemp(join(tmpdir(), 'hershucv-pg-'))
      cleanups.push(() => rm(databaseDir, { recursive: true, force: true, maxRetries: 5 }))
      const port = await freePort()
      const postgres = new EmbeddedPostgres({
        databaseDir,
        port,
        user: 'postgres',
        password: 'test',
        persistent: true,
        initdbFlags: ['--encoding=UTF8', '--locale=C'],
        onLog: () => {}
      })
      await postgres.initialise()
      await postgres.start()
      cleanups.push(() => postgres.stop())
      postgresUrl = `postgres://postgres:test@127.0.0.1:${port}/postgres`
    }
    project.provide('postgresUrl', postgresUrl)

    let s3: Record<string, string>
    if (process.env.TEST_S3_ENDPOINT) {
      s3 = {
        S3_ENDPOINT: process.env.TEST_S3_ENDPOINT,
        S3_REGION: 'us-east-1',
        S3_BUCKET: process.env.TEST_S3_BUCKET!,
        S3_ACCESS_KEY_ID: process.env.TEST_S3_ACCESS_KEY_ID!,
        S3_SECRET_ACCESS_KEY: process.env.TEST_S3_SECRET_ACCESS_KEY!,
        S3_FORCE_PATH_STYLE: 'true'
      }
    } else {
      // @ts-expect-error s3rver 没有类型声明
      const { default: S3rver } = await import('s3rver')
      const directory = await mkdtemp(join(tmpdir(), 'hershucv-s3-'))
      cleanups.push(() => rm(directory, { recursive: true, force: true, maxRetries: 5 }))
      const port = await freePort()
      const server = new S3rver({
        address: '127.0.0.1',
        port,
        directory,
        silent: true,
        configureBuckets: [{ name: 'hershucv-test' }]
      })
      await server.run()
      cleanups.push(() => server.close())
      s3 = {
        S3_ENDPOINT: `http://127.0.0.1:${port}`,
        S3_REGION: 'us-east-1',
        S3_BUCKET: 'hershucv-test',
        S3_ACCESS_KEY_ID: 'S3RVER',
        S3_SECRET_ACCESS_KEY: 'S3RVER',
        S3_FORCE_PATH_STYLE: 'true'
      }
    }
    project.provide('s3', s3)
  } catch (error) {
    await teardown()
    throw error
  }
  return teardown
}
