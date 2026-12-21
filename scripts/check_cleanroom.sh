#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
# Five-gate clean-room check: zero-binary / SPDX / privacy / manifests / syntax.
# Repo specifics come from scripts/cleanroom.env (THIRD_PARTY_PREFIXES).
set -u
cd "$(dirname "$0")/.." || exit 2
G=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
cd "$G" || exit 2

THIRD_PARTY_PREFIXES=""
[ -f scripts/cleanroom.env ] && . scripts/cleanroom.env

if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  mapfile -d '' -t FILES < <(git -c core.quotepath=false ls-files -z)
else
  mapfile -d '' -t FILES < <(find . -type f -not -path './.git/*' -print0 | sed -z 's#^\./##' | sort -z)
fi

P=0; F=0
ok()  { echo "PASS  $*"; P=$((P+1)); }
bad() { echo "FAIL  $*"; F=$((F+1)); }

# Gate 1: zero binary artefacts in git
bin=0
for f in "${FILES[@]}"; do
  case "${f##*.}" in
    itb|png|jpg|jpeg|gif|ico|bmp|webp|lmo|mo|ttf|woff|woff2|otf|eot|ko|bin|so|o|a|exe|dll|zip|gz|xz|bz2|7z|rar|pdf|deb|ipk|apk)
      echo "  binary-tracked: $f"; bin=$((bin+1));;
  esac
done
if [ "$bin" -eq 0 ]; then ok "gate1 zero-binary: 0 binary files tracked (${#FILES[@]} files)"; else bad "gate1 zero-binary: $bin binary files tracked"; fi

# Gate 2: SPDX coverage (in-file header or .reuse/dep5 pattern)
miss=0; spdx=0; depn=0
DEPCOV=()
if [ -f .reuse/dep5 ] && [ -f scripts/spdx_dep5.py ]; then
  mapfile -t DEPCOV < <(python3 scripts/spdx_dep5.py .reuse/dep5 "${FILES[@]}")
fi
in_dep() { local x; for x in "${DEPCOV[@]:-}"; do [ "$x" = "$1" ] && return 0; done; return 1; }
for f in "${FILES[@]}"; do
  case "$f" in *.itb|*.png|*.ko|*.bin|*.so|*.gz) continue;; esac
  if grep -q "SPDX-License-Identifier" "$f" 2>/dev/null; then spdx=$((spdx+1))
  elif in_dep "$f"; then depn=$((depn+1))
  else echo "  missing-spdx: $f"; miss=$((miss+1)); fi
done
if [ "$miss" -eq 0 ]; then ok "gate2 spdx: $spdx header + $depn dep5 = $((spdx+depn)) files (100%)"; else bad "gate2 spdx: $miss files without header or dep5 coverage"; fi

# Gate 3: privacy (real WAN IPv4/IPv6 prefixes, hardware MACs, LOID tail)
priv=0
PAT='(223\.166\.[0-9]+\.[0-9]+|139\.226\.[0-9]+\.[0-9]+|2408:[0-9a-f]{4}:[0-9a-f]{4}:|f8:de:73:6b:22:85|f8:58:28:b8:3a|([Ll][Oo][Ii][Dd]|逻辑 ?ID)[^0-9]{0,24}137975|137975[^0-9]{0,12}(LOID|逻辑))'
for f in "${FILES[@]}"; do
  case "$f" in *.patch|*.diff|*.itb|*.ko|*.bin|*.png) continue;; esac
  case "$f" in scripts/check_cleanroom.sh|tests/run_tests.sh|scripts/cleanroom.env) continue;; esac
  if LC_ALL=C grep -nE "$PAT" "$f" >/dev/null 2>&1; then echo "  privacy-hit: $f"; priv=$((priv+1)); fi
done
if [ "$priv" -eq 0 ]; then ok "gate3 privacy: 0 files with real WAN IP / hardware MAC / LOID"; else bad "gate3 privacy: $priv files match private identifiers"; fi

# Gate 4: checksum manifests
man=0; badm=0
while IFS= read -r mf; do
  d=$(dirname "$mf"); b=$(basename "$mf")
  case "$b" in
    MD5SUMS.txt) if (cd "$d" && md5sum -c --quiet "$b" >/dev/null 2>&1); then man=$((man+1)); echo "  ok-manifest: $mf ($(wc -l < "$mf" | tr -d ' ') lines)"; else badm=$((badm+1)); echo "  bad-manifest: $mf"; fi;;
    SHA256SUMS.txt) if (cd "$d" && sha256sum -c --quiet "$b" >/dev/null 2>&1); then man=$((man+1)); echo "  ok-manifest: $mf ($(wc -l < "$mf" | tr -d ' ') lines)"; else badm=$((badm+1)); echo "  bad-manifest: $mf"; fi;;
  esac
done < <(find . -path ./.git -prune -o \( -name MD5SUMS.txt -o -name SHA256SUMS.txt \) -print | sed 's#^\./##' | sort)
if [ "$badm" -eq 0 ]; then ok "gate4 manifests: $man checksum manifests verified"; else bad "gate4 manifests: $badm manifests failed"; fi

# Gate 5: syntax / compile gate
syn=0; bads=0
have_node=0; command -v node >/dev/null 2>&1 && have_node=1
for f in "${FILES[@]}"; do
  case "$f" in
    *.sh) if bash -n "$f" 2>/dev/null; then syn=$((syn+1)); else bads=$((bads+1)); echo "  bash-n-fail: $f"; fi;;
    *.js) if [ "$have_node" = 1 ]; then
            if grep -qE '^[[:space:]]*(import|export)[[:space:]]' "$f"; then
              cp "$f" /tmp/cleanroom_esm_check.mjs
              if node --check /tmp/cleanroom_esm_check.mjs 2>/dev/null; then syn=$((syn+1)); else bads=$((bads+1)); echo "  node-esm-fail: $f"; fi
              rm -f /tmp/cleanroom_esm_check.mjs
            else
              if node --check "$f" 2>/dev/null; then syn=$((syn+1)); else
                cp "$f" /tmp/cleanroom_esm_check.mjs
                if node --check /tmp/cleanroom_esm_check.mjs 2>/dev/null; then syn=$((syn+1)); else bads=$((bads+1)); echo "  node-fail: $f"; fi
                rm -f /tmp/cleanroom_esm_check.mjs
              fi
            fi
          fi;;
    *.json) if python3 -m json.tool "$f" >/dev/null 2>&1; then syn=$((syn+1)); else bads=$((bads+1)); echo "  json-fail: $f"; fi;;
  esac
done
if [ -f tests/contract/contract_abi.c ]; then
  if gcc -std=c11 -Werror -c tests/contract/contract_abi.c -o /tmp/cleanroom_contract.o 2>/dev/null; then syn=$((syn+1)); rm -f /tmp/cleanroom_contract.o; else bads=$((bads+1)); echo "  contract-fail: tests/contract/contract_abi.c"; fi
fi
if [ "$bads" -eq 0 ]; then ok "gate5 syntax: $syn sh/js/json/contract targets passed"; else bad "gate5 syntax: $bads targets failed"; fi

echo "CLEANROOM RESULT: PASS=$P FAIL=$F"
[ "$F" -eq 0 ]
