#!/usr/bin/env bash
# 用法：test-image.sh <镜像>。验证零配置启动，以及删除并重建容器后数据仍在。
set -euo pipefail

image=$1
name="hershucv-test-$$"
volume="$name-data"

cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker volume rm "$volume" >/dev/null 2>&1 || true
}
trap cleanup EXIT

run() {
  docker run -d --name "$name" -v "$volume:/data" "$image" >/dev/null
  for _ in $(seq 60); do
    if body=$(docker exec "$name" node -e 'fetch("http://127.0.0.1:3000/api/health").then(async r => { console.log(await r.text()); process.exit(r.ok ? 0 : 1) }, () => process.exit(1))' 2>/dev/null); then
      echo "$body"
      [[ $body == '{"status":"ok","database":"pglite","storage":"local"}' ]]
      return
    fi
    sleep 1
  done
  docker logs "$name"
  return 1
}

# PGlite 只允许单进程访问，因此在服务停止后用一次性容器读写
offline() {
  docker run --rm -v "$volume:/data" "$image" node --input-type=module -e "
    import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
    // 镜像内只带 Nitro 追踪到的文件，没有 CJS 入口，直接导入 ESM 入口
    const m = await import('/app/.output/server/node_modules/@electric-sql/pglite/dist/index.js')
    const db = await m.PGlite.create('/data/pglite')
    $1
    await db.close()
  "
}

run
docker stop "$name" >/dev/null
offline "await db.query(\"insert into app_setting (key, value) values ('marker', '42')\"); mkdirSync('/data/uploads', { recursive: true }); writeFileSync('/data/uploads/marker.txt', 'kept')"
docker rm "$name" >/dev/null

run
docker stop "$name" >/dev/null
offline "
  const { rows } = await db.query(\"select value from app_setting where key = 'marker'\")
  if (rows[0]?.value !== 42) throw new Error('数据库数据丢失')
  if (readFileSync('/data/uploads/marker.txt', 'utf8') !== 'kept') throw new Error('文件丢失')
"
docker rm "$name" >/dev/null
echo '重建容器后数据保留'

# 配置错误必须退出，不能回退到本地存储
if docker run --rm --name "$name" -e S3_BUCKET=partial "$image"; then
  echo 'S3 配置不完整时不应启动成功' >&2
  exit 1
fi
echo '配置不完整时已报错退出'
