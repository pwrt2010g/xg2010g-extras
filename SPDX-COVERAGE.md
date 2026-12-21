<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->
# SPDX header coverage policy

Required header (`SPDX-License-Identifier`) on every self-authored text file:
Markdown / plain text → `CC-BY-SA-4.0`; shell / JS / ucode / Lua / CSS / HTML → `GPL-2.0-or-later`.

Exempt from in-file headers (and why):

1. `*.patch`, `*.diff` — third-party or locally adapted patch text; adding an
   SPDX line would alter the patch payload. Provenance is in `01-补丁/00-README-补丁说明.md`.
2. `*.json` — data/menu/ACL manifests must remain valid JSON without comments.
3. Third-party trees: `03-主题/pwrt2010g/`, `03-主题/maofan/`, `10-扩展包/`.
   Their original headers/licences are left untouched (see `THIRD-PARTY.md`).
4. Runtime byte-exact mirrors: `02-自建页面/root/`, `03-主题/qwrt/root/`.
   These files must stay byte-identical to the files deployed on the router
   (md5 in README tables / self-test scripts); a header would change md5.
   They are self-authored and covered by the repository licence.
5. Licence / policy files themselves (`LICENSE`, `THIRD-PARTY.md`, `SPDX-COVERAGE.md`,
   `BINARIES.md`, `README.md`) do carry SPDX where the format allows; `*.yml` CI
   workflow carries a comment header.

`scripts/check_cleanroom.sh` gate 2 enforces exactly this policy on every tracked file.
