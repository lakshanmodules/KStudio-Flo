# Vendored sources

Third-party source kept in the tree, unmodified, so a build does not depend on a fetch at configure
time.

## bmx

- Upstream: https://github.com/bbc/bmx
- Commit: `278a9027580ea5f4a27d5d5040d5dc208c6ef538` (bbc/bmx, 22 Dec 2025 "Update README.md")
- Licence: BSD-2-Clause, in `bmx/COPYING`. bmx ships its licence as `COPYING`, not `LICENSE`.
- Nothing in `bmx/` has been patched, renamed or removed. The whole upstream tree at that commit is
  here, including `test/`, which the build turns off with `BMX_BUILD_TESTING=OFF`.
- Built by `.github/workflows/windows-desktop.yml`, job `bmx-mxf`, on the Windows runner only. On
  MSVC bmx does not link a UUID library (ole32 is already linked) and builds uriparser and expat
  itself, from `FetchContent` at configure time, because `cmake/ext_uriparser.cmake` and
  `cmake/ext_expat.cmake` take that branch when `MSVC` is set.
