#!/usr/bin/env bash
# 按 docs/自部署.md 的命令演练部署、备份恢复和存储迁移。需要本机已有 tianmiao8152/hershucv 镜像。
# 会创建并删除名为 hershucv* 的容器和数据卷，只应在 CI 或专用环境运行。
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ ${CI:-} != true && ${ALLOW_DRILL:-} != true ]]; then
  echo '本脚本会删除 hershucv 容器和数据卷；确认后设置 ALLOW_DRILL=true 再运行' >&2
  exit 1
fi

work=$(mktemp -d)
site=http://127.0.0.1:3000

cleanup() {
  status=$?
  if ((status)); then docker logs hershucv 2>&1 | tail -30 || true; fi
  docker rm -f hershucv hershucv-postgres hershucv-s3 >/dev/null 2>&1 || true
  docker volume rm hershucv-data hershucv-restored hershucv-back >/dev/null 2>&1 || true
  docker network rm hershucv-net >/dev/null 2>&1 || true
  rm -rf "$work" 2>/dev/null || sudo rm -rf "$work" || true
}
trap cleanup EXIT

step() { echo; echo "== $*"; }

# healthy <数据库> <存储>
healthy() {
  local body
  for _ in $(seq 60); do
    if body=$(curl -fsS "$site/api/health" 2>/dev/null); then
      echo "$body"
      [[ $body == "{\"status\":\"ok\",\"database\":\"$1\",\"storage\":\"$2\"}" ]]
      return
    fi
    sleep 1
  done
  echo '站点未在 60 秒内就绪' >&2
  return 1
}
check() { node scripts/deploy-check.mjs "$1" "$site" "$work/state.json"; }

step '镜像内没有密钥和多余文件，以普通用户运行'
[[ $(docker run --rm tianmiao8152/hershucv id -u) == 1000 ]]
docker inspect --format '{{join .Config.Env "\n"}}' tianmiao8152/hershucv
found=$(docker run --rm tianmiao8152/hershucv sh -c "find /app /data \( -name '.env*' -o -name '.git' -o -name '*.pem' -o -name '*.key' \); grep -rlE 'ghp_[A-Za-z0-9]{30}|github_pat_[A-Za-z0-9_]{30}|AKIA[0-9A-Z]{16}|AKID[A-Za-z0-9]{20}|PRIVATE KEY-----[^A-Za-z]{0,4}MII' /app || true")
if [[ -n $found ]]; then
  echo "镜像内有可疑文件：$found" >&2
  exit 1
fi

step '全新环境启动'
docker run -d --name hershucv --restart unless-stopped -p 3000:3000 -e ADMIN_EMAIL=drill@hershucv.test -v hershucv-data:/data tianmiao8152/hershucv
healthy pglite local
check seed

step '备份本地数据，删除容器和数据卷后恢复'
docker stop hershucv
docker run --rm --user root -v hershucv-data:/data:ro -v "$work:/backup" tianmiao8152/hershucv tar -czf /backup/hershucv.tar.gz -C /data .
docker rm hershucv
docker volume rm hershucv-data
docker run --rm --user root -v hershucv-restored:/data -v "$work:/backup:ro" tianmiao8152/hershucv tar -xzf /backup/hershucv.tar.gz -C /data
docker run -d --name hershucv --restart unless-stopped -p 3000:3000 -v hershucv-restored:/data tianmiao8152/hershucv
healthy pglite local
check verify

step '准备 PostgreSQL 和 S3 兼容存储'
docker network create hershucv-net
docker run -d --name hershucv-postgres --network hershucv-net -e POSTGRES_PASSWORD=drill postgres:17
docker run -d --name hershucv-s3 --network hershucv-net -e RUSTFS_ACCESS_KEY=drill-user -e RUSTFS_SECRET_KEY=drill-password rustfs/rustfs:1.1.0
rclone() {
  docker run --rm --network hershucv-net -v "$work:/backup" \
    -e RCLONE_CONFIG_S3_TYPE=s3 -e RCLONE_CONFIG_S3_PROVIDER=Other -e RCLONE_CONFIG_S3_ENDPOINT=http://hershucv-s3:9000 \
    -e RCLONE_CONFIG_S3_ACCESS_KEY_ID=drill-user -e RCLONE_CONFIG_S3_SECRET_ACCESS_KEY=drill-password \
    rclone/rclone:1 "$@"
}
for _ in $(seq 30); do rclone lsd s3: --retries 1 --low-level-retries 1 >/dev/null 2>&1 && break; sleep 1; done
rclone mkdir s3:hershucv || { docker logs hershucv-s3 2>&1 | tail -20; exit 1; }
for _ in $(seq 30); do docker exec hershucv-postgres pg_isready -h 127.0.0.1 -U postgres && break; sleep 1; done
cat >"$work/new.env" <<'EOF'
DATABASE_URL=postgres://postgres:drill@hershucv-postgres:5432/postgres
S3_ENDPOINT=http://hershucv-s3:9000
S3_REGION=us-east-1
S3_BUCKET=hershucv
S3_ACCESS_KEY_ID=drill-user
S3_SECRET_ACCESS_KEY=drill-password
S3_FORCE_PATH_STYLE=true
EOF

step '迁移：本地 → PostgreSQL + S3'
docker stop hershucv
docker run --rm --network hershucv-net --env-file "$work/new.env" -v hershucv-restored:/data tianmiao8152/hershucv node .output/server/data.mjs database
docker run --rm --network hershucv-net --env-file "$work/new.env" -v hershucv-restored:/data tianmiao8152/hershucv node .output/server/data.mjs files
docker rm hershucv
if docker run --rm --network hershucv-net --env-file "$work/new.env" -v hershucv-restored:/data tianmiao8152/hershucv node .output/server/data.mjs database; then
  echo '目标数据库非空时不应再次写入' >&2
  exit 1
fi
# 不挂载数据卷，确认内容只来自外部服务
docker run -d --name hershucv --network hershucv-net --env-file "$work/new.env" -p 3000:3000 tianmiao8152/hershucv
healthy postgres s3
check verify

step '备份 PostgreSQL 和 S3，清空后恢复'
docker stop hershucv
docker exec hershucv-postgres pg_dump -U postgres -Fc postgres >"$work/hershucv.dump"
rclone sync s3:hershucv /backup/files
docker exec hershucv-postgres dropdb -U postgres --maintenance-db=template1 postgres
docker exec hershucv-postgres createdb -U postgres --maintenance-db=template1 postgres
rclone delete s3:hershucv
[[ -z $(rclone lsf -R --files-only s3:hershucv) ]]
docker exec -i hershucv-postgres pg_restore -U postgres -d postgres --no-owner --exit-on-error <"$work/hershucv.dump"
rclone sync /backup/files s3:hershucv
docker start hershucv
healthy postgres s3
check verify

step '迁移：PostgreSQL + S3 → 本地'
docker rm -f hershucv
sed 's/^/SOURCE_/' "$work/new.env" >"$work/source.env"
docker run --rm --network hershucv-net --env-file "$work/source.env" -v hershucv-back:/data tianmiao8152/hershucv node .output/server/data.mjs database
docker run --rm --network hershucv-net --env-file "$work/source.env" -v hershucv-back:/data tianmiao8152/hershucv node .output/server/data.mjs files
docker run -d --name hershucv -p 3000:3000 -v hershucv-back:/data tianmiao8152/hershucv
healthy pglite local
check verify
docker rm -f hershucv

step 'docker compose 启动'
docker compose up -d
healthy pglite local
docker compose down

step '全部演练通过'
