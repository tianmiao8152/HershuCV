#!/usr/bin/env bash
# 在项目根目录执行：bash scripts/test-fpk-sign.sh。需要先执行 npm run build:fpk，并安装 openssl。
# 用临时生成的证书演练签名和校验。这些证书不是飞牛签发的，生成的包只用于测试，结束后全部删除。
set -euo pipefail
export MSYS_NO_PATHCONV=1

work=dist/sign-test
rm -rf "$work"
mkdir -p "$work"
trap 'rm -rf "$work"' EXIT

die() { echo "失败：$1" >&2; exit 1; }
# rejects <应出现的提示> <命令…>：命令必须失败，并给出指定原因
rejects() {
  local want=$1 out; shift
  if out=$("$@" 2>&1); then die "应当失败：$want"; fi
  grep -qF -- "$want" <<<"$out" || die "应提示“$want”，实际为：$out"
  echo "已拒绝：$want"
}
sign() { FNPACK_KEY=$1 FNPACK_CERT=$2 FPK_OUTPUT_DIR=$work node scripts/build-fpk.mjs --prebuilt; }
verify() { node scripts/verify-fpk.mjs "$@"; }

ext=$'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=codeSigning'
printf '%s\n' "$ext" >"$work/leaf.ext"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj '/CN=Test CA' -keyout "$work/ca.key" -out "$work/ca.crt" 2>/dev/null
# fnpack 要求证书的 O 为 fnOS；other 用来确认其他平台的证书会被拒绝
for name in a b other; do
  org=fnOS; [[ $name != other ]] || org=Other
  openssl req -new -newkey rsa:2048 -nodes -subj "/CN=Test $name/O=$org/OU=P1" -keyout "$work/$name.key" -out "$work/$name.csr" 2>/dev/null
  openssl x509 -req -in "$work/$name.csr" -CA "$work/ca.crt" -CAkey "$work/ca.key" -CAcreateserial -days 2 -extfile "$work/leaf.ext" -out "$work/$name.crt" 2>/dev/null
done

echo '== 签名并校验'
sign "$work/a.key" "$work/a.crt" >"$work/log" 2>&1 || { cat "$work/log"; die '签名失败'; }
tail -1 "$work/log"
fpk=$(ls "$work"/*.fpk)
[[ $fpk != *-unsigned.fpk ]] || die '已签名的包被标为未签名'
verify "$fpk" --cert "$work/a.crt"

echo '== 日志和安装包中没有私钥'
mkdir -p "$work/x/app"
tar -xzf - -C "$work/x" <"$fpk"
tar -xzf - -C "$work/x/app" <"$work/x/app.tgz"
line=$(sed -n 2p "$work/a.key")
if grep -rqF -- "$line" "$work/x" "$work/log"; then die '发现私钥内容'; fi
echo '未发现'

echo '== 错误的签名材料'
rejects '必须同时设置' sign "$work/a.key" ''
rejects '私钥与证书不匹配' sign "$work/b.key" "$work/a.crt"
rejects '私钥不是有效的 PEM 私钥' sign "$work/a.crt" "$work/a.crt"
rejects '证书不是有效的 PEM 证书' sign "$work/a.key" "$work/a.key"
rejects 'Certificate platform mismatch' sign "$work/other.key" "$work/other.crt"
rejects 'Packing failed' sign "$work/ca.key" "$work/ca.crt"

echo '== 被改动或标错的安装包'
rejects '包内证书不是配置的证书' verify "$fpk" --cert "$work/b.crt"
rejects '含有签名文件' verify "$fpk" --unsigned
rm -rf "$work/x/app"
repack() { tar -czf - -C "$work/x" . >"$work/changed.fpk"; }
cp "$work/x/manifest" "$work/manifest"
echo '# changed' >>"$work/x/manifest"; repack
rejects 'manifest 与签名清单的摘要不一致' verify "$work/changed.fpk" --cert "$work/a.crt"
cp "$work/manifest" "$work/x/manifest"
echo extra >"$work/x/extra"; repack
rejects '签名清单与包内文件不一致' verify "$work/changed.fpk" --cert "$work/a.crt"
rm "$work/x/extra"
cp "$work/x/META-INF/signature.json" "$work/signature.json"
node -e 'const fs = require("fs"), p = process.argv[1], s = JSON.parse(fs.readFileSync(p)); const b = Buffer.from(s.signature, "base64"); b[100] ^= 1; s.signature = b.toString("base64"); fs.writeFileSync(p, JSON.stringify(s))' "$work/x/META-INF/signature.json"; repack
rejects '签名值不是由证书对应的私钥生成' verify "$work/changed.fpk" --cert "$work/a.crt"
rm -r "$work/x/META-INF"; repack
rejects '没有签名' verify "$work/changed.fpk" --cert "$work/a.crt"
rejects '必须以 -unsigned.fpk 结尾' verify "$work/changed.fpk" --unsigned

echo '== 签名演练通过'
