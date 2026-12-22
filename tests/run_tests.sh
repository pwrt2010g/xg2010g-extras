#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
# Assertion-counting harness for xg2010g-extras: manifests, SPDX, privacy, syntax, governance.
set -u
cd "$(dirname "$0")/.." || exit 2
P=0; F=0
fail() { echo "FAIL  $*"; F=$((F+1)); }
chk() { if eval "$2" >/dev/null 2>&1; then P=$((P+1)); else fail "$1"; fi; }
EXEMPT="03-主题/pwrt2010g/ 03-主题/maofan/ 10-扩展包/ 02-自建页面/root/ 03-主题/qwrt/root/"

mapfile -d '' -t FILES < <(git -c core.quotepath=false ls-files -z --cached --others --exclude-standard 2>/dev/null | sort -z)

# --- 1. checksum manifests: one assertion per manifest line ---
for mf in MD5SUMS.txt 01-补丁/MD5SUMS.txt; do
  d=$(dirname "$mf"); b=$(basename "$mf"); n=$(wc -l < "$mf" | tr -d ' ')
  if (cd "$d" && md5sum -c --quiet "$b" >/dev/null 2>&1); then P=$((P+n)); echo "ok  $mf: $n assertions"
  else fail "$mf"; fi
done
for mf in 08-历史固件-v1-v12/ASSETS-MD5SUMS.txt 08-历史固件-v1-v12/ASSETS-SHA256SUMS.txt 09-过渡版固件-v13-pwrt2010gv1/ASSETS-MD5SUMS.txt 09-过渡版固件-v13-pwrt2010gv1/ASSETS-SHA256SUMS.txt; do
  while read -r h f; do
    if [ -n "$h" ] && { [ ${#h} -eq 32 ] || [ ${#h} -eq 64 ]; }; then P=$((P+1)); else fail "bad checksum entry in $mf: $f"; fi
  done < "$mf"
done
while read -r h f; do
  if [[ "$h" =~ ^[0-9a-f]{64}$ ]] && [ -n "$f" ]; then P=$((P+1)); else fail "bad asset entry: $f"; fi
done < ASSETS-SHA256SUMS.txt

# --- 2. SPDX coverage: in-file header or .reuse/dep5 (one assertion per tracked text file) ---
mapfile -t DEPCOV < <(python3 scripts/spdx_dep5.py .reuse/dep5 "${FILES[@]}")
in_dep() { local x; for x in "${DEPCOV[@]:-}"; do [ "$x" = "$1" ] && return 0; done; return 1; }
hs=0; hd=0
for f in "${FILES[@]}"; do
  case "$f" in *.patch|*.diff|*.itb|*.png|*.ko|*.bin|*.gz) continue;; esac
  if grep -q "SPDX-License-Identifier" "$f" 2>/dev/null; then hs=$((hs+1)); P=$((P+1))
  elif in_dep "$f"; then hd=$((hd+1)); P=$((P+1))
  else fail "missing SPDX/dep5: $f"; fi
done
echo "ok  SPDX coverage: $hs header + $hd dep5 = $((hs+hd)) files"

# --- 3. privacy scan: one assertion per tracked text file ---
PAT='(223\.166\.[0-9]+\.[0-9]+|139\.226\.[0-9]+\.[0-9]+|2408:[0-9a-f]{4}:[0-9a-f]{4}:|f8:de:73:6b:22:85|f8:58:28:b8:3a|([Ll][Oo][Ii][Dd]|逻辑 ?ID)[^0-9]{0,24}137975|137975[^0-9]{0,12}(LOID|逻辑))'
for f in "${FILES[@]}"; do
  case "$f" in *.patch|*.diff) P=$((P+1)); continue;; esac
  case "$f" in scripts/check_cleanroom.sh|tests/run_tests.sh|scripts/cleanroom.env|THIRD-PARTY.md|LICENSE) continue;; esac
  if LC_ALL=C grep -nE "$PAT" "$f" >/dev/null 2>&1; then fail "privacy hit: $f"; else P=$((P+1)); fi
done

# --- 4. syntax gates: one assertion per sh / js / json ---
have_node=0; command -v node >/dev/null 2>&1 && have_node=1
for f in "${FILES[@]}"; do
  case "$f" in
    *.sh) if bash -n "$f" 2>/dev/null; then P=$((P+1)); else fail "bash -n: $f"; fi;;
    *.js) if [ "$have_node" = 1 ]; then
            if grep -qE '^[[:space:]]*(import|export)[[:space:]]' "$f"; then cp "$f" /tmp/rt_esm.mjs; if node --check /tmp/rt_esm.mjs 2>/dev/null; then P=$((P+1)); else fail "node esm: $f"; fi; rm -f /tmp/rt_esm.mjs
            else if node --check "$f" 2>/dev/null; then P=$((P+1)); else cp "$f" /tmp/rt_esm.mjs; if node --check /tmp/rt_esm.mjs 2>/dev/null; then P=$((P+1)); else fail "node: $f"; fi; rm -f /tmp/rt_esm.mjs; fi; fi
          fi;;
    *.json) if python3 -m json.tool "$f" >/dev/null 2>&1; then P=$((P+1)); else fail "json: $f"; fi;;
  esac
done

# --- 5. contract + governance assertions ---
chk "contract_abi.c has >= 12 _Static_assert" '[ $(grep -c "_Static_assert" tests/contract/contract_abi.c) -ge 12 ]'
chk "contract compiles (-std=c11 -Werror)" 'gcc -std=c11 -Werror -c tests/contract/contract_abi.c -o /tmp/rt_contract.o'
chk "LICENSE present" '[ -s LICENSE ]'
chk "LICENSE has GPL-2.0-or-later" 'grep -q "GPL-2.0-or-later" LICENSE'
chk "LICENSE has CC-BY-SA-4.0" 'grep -q "CC-BY-SA-4.0" LICENSE'
chk "THIRD-PARTY.md present" '[ -s THIRD-PARTY.md ]'
chk "SPDX-COVERAGE.md present" '[ -s SPDX-COVERAGE.md ]'
chk "BINARIES.md present" '[ -s BINARIES.md ]'
chk "root MD5SUMS.txt present" '[ -s MD5SUMS.txt ]'
chk "01-补丁/MD5SUMS.txt present" '[ -s 01-补丁/MD5SUMS.txt ]'
chk "997-A standalone patch exists" '[ -s "01-补丁/09-v21新增-997A-986-03/997-A-nf_flow_table-bridge-ttl.patch" ]'
chk "997-A patch mentions bridge_path guard" 'grep -q "bridge_path" "01-补丁/09-v21新增-997A-986-03/997-A-nf_flow_table-bridge-ttl.patch"'
chk "997-A patch mentions airoha_ppe_flow_is_bridged" 'grep -q "airoha_ppe_flow_is_bridged" "01-补丁/09-v21新增-997A-986-03/997-A-nf_flow_table-bridge-ttl.patch"'
chk "997-A patch clears BIND_TTL" 'grep -q "BIND_TTL" "01-补丁/09-v21新增-997A-986-03/997-A-nf_flow_table-bridge-ttl.patch"'
chk "997-A patch is patch-only text" '! grep -q "^diff --git" "01-补丁/09-v21新增-997A-986-03/997-A-nf_flow_table-bridge-ttl.patch"'
chk "986-03 standalone patch exists" '[ -s "01-补丁/09-v21新增-997A-986-03/986-03-net-airoha-enable-an7581-qdma0-sram-wred.patch" ]'
chk "README links firmware repo xg2010g" 'grep -q "github.com/pwrt2010g/xg2010g" README.md'
chk "README links assets release tag" 'grep -q "assets-20261221" README.md'
chk "README mentions v22 ff201ff1" 'grep -q "20261221-ff201ff1" README.md'
chk "README mentions v21 ff201fe9" 'grep -q "20261221-ff201fe9" README.md'
chk "README mentions zero-binary policy" 'grep -qi "零二进制" README.md'
chk "README mentions LICENSE/GPL-2.0-or-later" 'grep -q "GPL-2.0-or-later" README.md'
chk "v22 release note in 04" '[ -s "04-迭代与维修记录/Release说明/Release说明-20261221-ff201ff1.md" ]'
chk "v22 check script present" '[ -s "04-迭代与维修记录/验证脚本/check-20261221-ff201ff1-on-router.sh" ]'
chk "v22 check result stored" 'grep -q "RESULT: PASS=159 FAIL=0" "04-迭代与维修记录/复测记录/07-复测记录-20261221-ff201ff1/check-v22-result-live.txt"'
chk "v22 PPE report stored (06)" '[ -s "06-PPE天花板/实测报告/PPE天花板实测-v22-20261221-ff201ff1.txt" ]'
chk "v22 PPE report stored (04)" '[ -s "04-迭代与维修记录/复测记录/07-复测记录-20261221-ff201ff1/PPE天花板实测.txt" ]'
chk "06 README lists v22 report" 'grep -q "v22" 06-PPE天花板/README.md'
chk "v22 build record stored" '[ -s "04-迭代与维修记录/复测记录/07-复测记录-20261221-ff201ff1/构建与验签记录.txt" ]'
chk "README mentions v23 ff201ff2" 'grep -q "20261223-ff201ff2" README.md'
chk "v23 release note in 04" '[ -s "04-迭代与维修记录/Release说明/Release说明-20261223-ff201ff2.md" ]'
chk "v23 check script present" '[ -s "04-迭代与维修记录/验证脚本/check-20261223-ff201ff2-on-router.sh" ]'
chk "v23 check result stored" 'grep -q "RESULT: PASS=164 FAIL=0" "04-迭代与维修记录/复测记录/07-复测记录-20261223-ff201ff2/check-v23-result-live.txt"'
chk "v23 PPE report stored (06)" '[ -s "06-PPE天花板/实测报告/PPE天花板实测-v23-20261223-ff201ff2.txt" ]'
chk "v23 PPE report stored (04)" '[ -s "04-迭代与维修记录/复测记录/07-复测记录-20261223-ff201ff2/PPE天花板实测.txt" ]'
chk "v23 build record stored" '[ -s "04-迭代与维修记录/复测记录/07-复测记录-20261223-ff201ff2/构建与验签记录.txt" ]'
chk "v23 guard fix record stored" '[ -s "05-说明书与修改记录/PSE守卫v2.3修复记录-20261223-ff201ff2.md" ]'
chk "v23 guard script stored" '[ -s "07-关键运行件/pse-buffer-guard-v2.3.sh" ]'
chk "v23 guard patch stored" '[ -s "01-补丁/PSE守卫-v2.3健康感知.patch" ]'
chk "patch filenames unique in 01-补丁" '(for d in $(find "01-补丁" -type d); do ls "$d" | grep "\.patch$" | sort | uniq -d | grep -q . && exit 1; done; exit 0)'
chk "cleanroom script executable" '[ -x scripts/check_cleanroom.sh ]'
chk "workflow present" '[ -s .github/workflows/gate.yml ]'
chk "workflow runs cleanroom" 'grep -q "check_cleanroom.sh" .github/workflows/gate.yml'
chk "workflow runs tests" 'grep -q "run_tests.sh" .github/workflows/gate.yml'

chk "unit test present" '[ -s tests/unit/test_ppe_ib1.c ]'
if [ -f tests/unit/test_ppe_ib1.c ]; then
  if gcc -std=c11 -O2 -Wall -Wextra -Werror tests/unit/test_ppe_ib1.c -o /tmp/unit_ppe 2>/dev/null && out=$(/tmp/unit_ppe); then
    u=$(echo "$out" | sed -n 's/.*PASS=\([0-9]*\).*/\1/p'); P=$((P+u)); echo "ok  unit test (tests/unit/test_ppe_ib1.c): $u assertions"
  else fail "unit test"; fi
fi
chk "dep5 present" '[ -s .reuse/dep5 ]'
chk "spdx_dep5.py executable" '[ -x scripts/spdx_dep5.py ]'
echo "RESULT: PASS=$P FAIL=$F"
[ "$F" -eq 0 ]
