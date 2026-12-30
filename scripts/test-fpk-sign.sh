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

echo '== 读取 GitHub 中填写的签名材料'
mkdir -p "$work/m"
material() { FNOS_SIGNING_KEY=$1 FNOS_SIGNING_CERT=$2 node scripts/fpk-material.mjs "$work/m"; }
# accepts <说明> <私钥> <证书>：规范化后必须与原来的证书和私钥相同
accepts() {
  rm -f "$work"/m/*
  material "$2" "$3" >"$work/log" 2>&1 || { cat "$work/log"; die "应当接受：$1"; }
  [[ $(openssl x509 -in "$work/m/developer.crt" -noout -fingerprint -sha256) == "$print" ]] || die "$1：证书改变"
  [[ $(openssl pkey -in "$work/m/developer.key" -pubout) == "$pub" ]] || die "$1：私钥改变"
  if grep -qF -- "${line:0:24}" "$work/log" || grep -qF -- "${certline:0:24}" "$work/log"; then die "$1：日志含有签名材料"; fi
  echo "已接受：$1"
}
key=$(cat "$work/a.key"); crt=$(cat "$work/a.crt"); csr=$(cat "$work/a.csr")
print=$(openssl x509 -in "$work/a.crt" -noout -fingerprint -sha256)
pub=$(openssl pkey -in "$work/a.key" -pubout)
certline=$(sed -n 3p "$work/a.crt")
b64() { openssl base64 -A; }
accepts '标准 PEM' "$key" "$crt"
sign "$work/m/developer.key" "$work/m/developer.crt" >"$work/log" 2>&1 || { cat "$work/log"; die '规范化后签名失败'; }
accepts 'BOM 和 CRLF' "$(printf '\xef\xbb\xbf%s' "${key//$'\n'/$'\r\n'}")" "$(printf '\xef\xbb\xbf%s' "${crt//$'\n'/$'\r\n'}")"
accepts '换行写成 \n 并带引号' "\"${key//$'\n'/\\n}\"" "\"${crt//$'\n'/\\n}\""
accepts '换行变成空格' "${key//$'\n'/ }" "${crt//$'\n'/ }"
accepts '换行丢失' "${key//$'\n'/}" "${crt//$'\n'/}"
accepts 'PEM 的 Base64 编码' "$(b64 <"$work/a.key")" "$(b64 <"$work/a.crt")"
accepts 'DER 的 Base64 编码' "$(openssl pkcs8 -topk8 -nocrypt -in "$work/a.key" -outform DER | b64)" "$(openssl x509 -in "$work/a.crt" -outform DER | b64)"
accepts '附带上级证书' "$key" "$(cat "$work/ca.crt" "$work/a.crt")"
rejects 'FNOS_SIGNING_KEY 填写的是证书，可能与 FNOS_SIGNING_CERT 填反了' material "$crt" "$key"
rejects 'FNOS_SIGNING_CERT 填写的是私钥' material "$key" "$key"
rejects '填写的是证书请求 developer.csr' material "$key" "$csr"
rejects 'FNOS_SIGNING_CERT 内容不完整' material "$key" "$(sed '5,8d' "$work/a.crt")"
rejects 'BEGIN 或 END 行不完整' material "$key" "$(sed '$d' "$work/a.crt")"
rejects '含有 Base64 以外的字符' material "$key" "$(sed '3s/^./*/' "$work/a.crt")"
rejects '没有 BEGIN 行，也不是 Base64 编码' material "$key" './developer.crt'
rejects '带有口令' material "$(openssl pkcs8 -topk8 -in "$work/a.key" -passout pass:test)" "$crt"
rejects '私钥与证书不匹配' material "$(cat "$work/b.key")" "$crt"
rejects 'FNOS_SIGNING_CERT 是空的' material "$key" ' '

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
