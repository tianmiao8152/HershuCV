import { randomUUID } from 'node:crypto'
import { access, constants, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { StorageConfig } from '../config'

export interface Storage {
  kind: StorageConfig['kind']
  put(key: string, body: Uint8Array, contentType: string): Promise<void>
  /** 不存在时返回 null */
  get(key: string): Promise<Uint8Array | null>
  /** 幂等：不存在时不报错 */
  delete(key: string): Promise<void>
  check(): Promise<void>
}

const SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/

export function assertKey(key: string) {
  if (key.length > 512 || !key.split('/').every(part => SEGMENT.test(part))) {
    throw new Error('非法的存储 key')
  }
}

export async function openStorage(config: StorageConfig): Promise<Storage> {
  const storage = config.kind === 's3' ? await openS3(config) : openLocal(config.rootDir)
  await storage.check()
  return storage
}

function openLocal(rootDir: string): Storage {
  const pathOf = (key: string) => {
    assertKey(key)
    return join(rootDir, ...key.split('/'))
  }
  return {
    kind: 'local',
    async put(key, body) {
      const path = pathOf(key)
      await mkdir(dirname(path), { recursive: true })
      const temporary = `${path}.${randomUUID()}.tmp`
      try {
        await writeFile(temporary, body)
        await rename(temporary, path)
      } catch (error) {
        await rm(temporary, { force: true })
        throw error
      }
    },
    async get(key) {
      try {
        return new Uint8Array(await readFile(pathOf(key)))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
        throw error
      }
    },
    async delete(key) {
      await rm(pathOf(key), { force: true })
    },
    async check() {
      await mkdir(rootDir, { recursive: true })
      await access(rootDir, constants.W_OK)
    }
  }
}

async function openS3(config: Extract<StorageConfig, { kind: 's3' }>): Promise<Storage> {
  const { DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, NoSuchKey, PutObjectCommand, S3Client }
    = await import('@aws-sdk/client-s3')
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    // 部分 S3 兼容服务不支持 SDK 默认附加的 CRC 校验头
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED'
  })
  const Bucket = config.bucket
  return {
    kind: 's3',
    async put(key, body, contentType) {
      assertKey(key)
      await client.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }))
    },
    async get(key) {
      assertKey(key)
      try {
        const result = await client.send(new GetObjectCommand({ Bucket, Key: key }))
        return await result.Body!.transformToByteArray()
      } catch (error) {
        if (error instanceof NoSuchKey) return null
        throw error
      }
    },
    async delete(key) {
      assertKey(key)
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }))
    },
    async check() {
      await client.send(new HeadBucketCommand({ Bucket }))
    }
  }
}
