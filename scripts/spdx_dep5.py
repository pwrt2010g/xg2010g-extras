#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
"""Expand a REUSE-style .reuse/dep5 into the list of covered repository paths.

Usage: spdx_dep5.py .reuse/dep5 file1 file2 ...
Prints every given path matched by a `Files:` pattern (DEP-5 glob, '*' crosses '/').
"""
import fnmatch
import sys


def main():
    if len(sys.argv) < 2:
        return 2
    dep = sys.argv[1]
    pats = []
    with open(dep, encoding="utf-8") as fh:
        for line in fh:
            if line.startswith("Files:"):
                pats.extend(p for p in line[6:].split() if p != "*")
    for path in sys.argv[2:]:
        if any(fnmatch.fnmatchcase(path, p) for p in pats):
            print(path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
