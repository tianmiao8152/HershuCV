#!/usr/bin/env bash
# 在项目根目录执行：bash scripts/test-fpk.sh <fpk 文件>。检查包结构，并模拟飞牛应用中心的调用顺序：安装、启动、重启、升级、修改配置、卸载。
# 只模拟目录和 TRIM_* 变量，不能代替飞牛设备上的安装测试。
set -euo pipefail

fpk=$(realpath "$1")
version=$(node -p 'JSON.parse(require("fs").readFileSync("package.json", "utf8")).version')
root=$(mktemp -d)
port=${TEST_PORT:-3865}
base="http://127.0.0.1:$port"

export TRIM_APPNAME=com.tianmiao.HershuCV TRIM_SERVICE_PORT=$port
export TRIM_APPDEST="$root/target" TRIM_PKGETC="$root/etc" TRIM_PKGVAR="$root/var" TRIM_TEMP_LOGFILE="$root/message"
app="$root/app"

cleanup() {
  code=$?
  [ $code -eq 0 ] || { cat "$TRIM_TEMP_LOGFILE" "$TRIM_PKGVAR/hershucv.log" 2>/dev/null || true; }
  bash "$app/cmd/main" stop >/dev/null 2>&1 || true
  rm -rf "$root"
  exit $code
}
trap cleanup EXIT

step() { echo "== $1"; }
die() { echo "失败：$1" >&2; exit 1; }
status() { local code=0; bash "$app/cmd/main" status || code=$?; echo $code; }
unpack() {
  rm -rf "$app" "$TRIM_APPDEST"
  mkdir -p "$app" "$TRIM_APPDEST" "$TRIM_PKGETC" "$TRIM_PKGVAR"
  tar -xzf "$fpk" -C "$app"
  tar -xzf "$app/app.tgz" -C "$TRIM_APPDEST"
}
# request <方法> <路径> [JSON]，输出状态码；Cookie 保存在 $root/cookies
request() {
  curl -s -o "$root/body" -w '%{http_code}' -X "$1" -H "Origin: $base" -H 'Content-Type: application/json' \
    -b "$root/cookies" -c "$root/cookies" ${3:+-d "$3"} "$base$2"
}
expect() { local want=$1; shift; local got; got=$(request "$@"); [ "$got" = "$want" ] || { cat "$root/body"; die "$1 $2 返回 $got，应为 $want"; }; }

step '包结构'
unpack
for path in manifest config/privilege config/resource ICON.PNG ICON_256.PNG wizard/install wizard/config wizard/uninstall \
  cmd/{common,main,install_init,install_callback,upgrade_init,upgrade_callback,uninstall_init,uninstall_callback,config_init,config_callback}; do
  [ -s "$app/$path" ] || die "缺少 $path"
done
[ -z "$(find "$app" -maxdepth 1 \( -iname '*licen[sc]e*' -o -iname 'copying*' \))" ] || die '包根目录有许可证文件，安装时可能要求同意协议'
for path in COPYING server/index.mjs public/favicon.svg drizzle/meta/_journal.json ui/config ui/images/icon_64.png ui/images/icon_256.png; do
  [ -s "$TRIM_APPDEST/$path" ] || die "应用文件缺少 $path"
done
for script in "$app"/cmd/*; do
  bash -n "$script"
  # Windows 上的 fnpack 不保留可执行权限，只在 Linux 上检查
  [ "$(uname)" != Linux ] || [ -x "$script" ] || die "$(basename "$script") 没有可执行权限"
done
! grep -rlI $'\r' "$app"/{cmd,config,wizard,manifest} || die '脚本或配置含有 CRLF'
[ -z "$(find "$TRIM_APPDEST" "$app" -type l -o -name '.env*' -o -name '*.node' -o -name '*.so')" ] || die '包内有链接、环境变量文件或与架构相关的文件'
(cd "$app" && VERSION=$version node --input-type=module -e '
  import { readFileSync } from "node:fs"
  const json = path => JSON.parse(readFileSync(path, "utf8"))
  const manifest = Object.fromEntries(readFileSync("manifest", "utf8").split("\n").filter(line => line.includes("=")).map(line => [line.slice(0, line.indexOf("=")).trim(), line.slice(line.indexOf("=") + 1).trim()]))
  const png = path => { const data = readFileSync(path); return `${data.readUInt32BE(16)}x${data.readUInt32BE(20)}` }
  const check = (ok, text) => { if (!ok) throw new Error(text) }
  const entry = json("../target/ui/config")[".url"][manifest.desktop_applaunchname]
  check(manifest.version === process.env.VERSION, `安装包版本 ${manifest.version} 与项目版本 ${process.env.VERSION} 不一致`)
  // 包名不能再改：系统用它识别应用和数据目录，改动后已安装的应用无法升级
  check(manifest.appname === process.env.TRIM_APPNAME, `包名 ${manifest.appname} 不正确`)
  check(manifest.desktop_applaunchname === `${manifest.appname}.main`, "入口 ID 必须以包名为前缀")
  check(entry?.port === manifest.service_port, "入口端口与 manifest 不一致")
  check(json("config/privilege").defaults["run-as"] === "package", "应用必须以专用用户运行")
  json("config/resource")
  for (const name of ["install", "config", "uninstall"]) check(Array.isArray(json(`wizard/${name}`)), `wizard/${name} 格式不正确`)
  check(png("ICON.PNG") === "64x64" && png("ICON_256.PNG") === "256x256", "图标尺寸不正确")
  console.log(manifest.appname, manifest.version, manifest.platform, "fnOS >=", manifest.os_min_version, "端口", manifest.service_port)
')

step '安装：错误的邮箱会被拒绝，正确的邮箱写入配置'
bash "$app/cmd/install_init"
! wizard_admin_email=$'a@example.com\nAUTH_ALLOW_REGISTRATION=true' bash "$app/cmd/install_callback" || die '接受了错误的邮箱'
wizard_admin_email=admin@example.com bash "$app/cmd/install_callback"
grep -qx 'ADMIN_EMAIL=admin@example.com' "$TRIM_PKGETC/hershucv.env"
! grep -q '^AUTH_ALLOW_REGISTRATION' "$TRIM_PKGETC/hershucv.env" || die '配置中出现了注册开关'

step '启动和状态'
[ "$(status)" = 3 ]
bash "$app/cmd/main" start
[ "$(status)" = 0 ]
curl -fs "$base/api/health"; echo
expect 200 GET /
grep -q '鹤书简历' "$root/body"

step '注册默认关闭，只有管理员邮箱可以注册'
expect 403 POST /api/auth/sign-up/email '{"name":"other","email":"other@example.com","password":"test-password-1"}'
expect 200 POST /api/auth/sign-up/email '{"name":"admin","email":"admin@example.com","password":"test-password-1"}'
expect 200 GET /api/admin/settings

step '重启后数据仍在'
bash "$app/cmd/main" stop
[ "$(status)" = 3 ]
bash "$app/cmd/main" start
expect 200 GET /api/admin/settings

step '升级：替换应用文件，数据、配置和手动添加的变量不变'
echo 'APP_URL=http://nas.example.com:3865' >> "$TRIM_PKGETC/hershucv.env"
bash "$app/cmd/upgrade_init"
[ "$(status)" = 3 ]
unpack
bash "$app/cmd/upgrade_callback"
sed -i.bak '/^APP_URL=/d' "$TRIM_PKGETC/hershucv.env"; grep -q '^APP_URL=' "$TRIM_PKGETC/hershucv.env.bak"
bash "$app/cmd/main" start
expect 200 GET /api/admin/settings

step '修改配置：留空不变，更换邮箱后自动重启生效'
wizard_admin_email= bash "$app/cmd/config_callback"
grep -qx 'ADMIN_EMAIL=admin@example.com' "$TRIM_PKGETC/hershucv.env"
wizard_admin_email=second@example.com bash "$app/cmd/config_callback"
[ "$(grep -c '^ADMIN_EMAIL=' "$TRIM_PKGETC/hershucv.env")" = 1 ]
rm -f "$root/cookies"
expect 200 POST /api/auth/sign-up/email '{"name":"second","email":"second@example.com","password":"test-password-1"}'

step '配置有误时启动失败并说明原因'
bash "$app/cmd/main" stop
echo 'S3_BUCKET=partial' >> "$TRIM_PKGETC/hershucv.env"
! bash "$app/cmd/main" start || die '配置不完整时不应启动成功'
grep 'S3 配置不完整' "$TRIM_TEMP_LOGFILE"
sed -i.bak '/^S3_BUCKET=/d' "$TRIM_PKGETC/hershucv.env"

step '从旧包名迁移：按 docs/飞牛部署.md 备份并恢复到新的目录'
bash "$app/cmd/main" stop
tar -czf "$root/migrate.tar.gz" -C "$TRIM_PKGVAR" data -C "$TRIM_PKGETC" hershucv.env
export TRIM_PKGETC="$root/new/etc" TRIM_PKGVAR="$root/new/var"
unpack
wizard_admin_email= bash "$app/cmd/install_callback"
bash "$app/cmd/main" start
expect 403 POST /api/auth/sign-up/email '{"name":"second","email":"second@example.com","password":"test-password-1"}'
bash "$app/cmd/main" stop
rm -rf "${TRIM_PKGVAR:?}/data"
tar -xzf "$root/migrate.tar.gz" -C "$TRIM_PKGVAR" data
tar -xzf "$root/migrate.tar.gz" -C "$TRIM_PKGETC" hershucv.env
grep -qx 'ADMIN_EMAIL=second@example.com' "$TRIM_PKGETC/hershucv.env"
bash "$app/cmd/main" start
expect 200 POST /api/auth/sign-in/email '{"email":"second@example.com","password":"test-password-1"}'

step '卸载：默认保留数据，重新安装后可用；选择删除时清除'
bash "$app/cmd/main" start
wizard_data_action=keep bash "$app/cmd/uninstall_init"
[ "$(status)" = 3 ]
unpack
bash "$app/cmd/install_callback"
bash "$app/cmd/main" start
expect 200 POST /api/auth/sign-in/email '{"email":"second@example.com","password":"test-password-1"}'
wizard_data_action=delete bash "$app/cmd/uninstall_init"
bash "$app/cmd/uninstall_callback"
[ ! -e "$TRIM_PKGVAR/data" ] && [ ! -e "$TRIM_PKGETC/hershucv.env" ]

echo '== 全部通过'
