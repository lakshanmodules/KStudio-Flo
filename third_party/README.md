# Vendored sources

Third-party source kept in the tree, unmodified, so a build does not depend on a fetch at configure
time.

## bmx

- Upstream: https://github.com/bbc/bmx
- Commit: `278a9027580ea5f4a27d5d5040d5dc208c6ef538` (bbc/bmx, 22 Dec 2025 "Update README.md")
- Licence: BSD-3-Clause, in `bmx/COPYING`. bmx ships its licence as `COPYING`, not `LICENSE`.
  It is the three-clause form: clause 3 forbids using the BBC's name or the names of its
  contributors to endorse or promote derived products. The file is unedited.
- Nothing in `bmx/` has been patched, renamed or removed. The whole upstream tree at that commit is
  here, including `test/`, which the build turns off with `BMX_BUILD_TESTING=OFF`.
- Built by `.github/workflows/windows-desktop.yml`, job `bmx-mxf`, on the Windows runner only. On
  MSVC bmx does not link a UUID library (ole32 is already linked) and builds uriparser and expat
  itself, from `FetchContent` at configure time, because `cmake/ext_uriparser.cmake` and
  `cmake/ext_expat.cmake` take that branch when `MSVC` is set.
- Configured with `-DCMAKE_POLICY_VERSION_MINIMUM=3.5`, because libMXF and cmake-git-version-tracking
  (both fetched at configure time) declare `cmake_minimum_required` below 3.5, and CMake 4.5 on the
  current `windows-latest` image refuses that with "Compatibility with CMake < 3.5 has been removed".
  The flag is CMake's documented migration path and is passed on the command line only; no vendored
  or fetched source is patched. In the workflow the value is quoted, because PowerShell splits an
  unquoted argument starting with `-` at its first `.`, which delivers `...=3` and fails with
  `Invalid CMAKE_POLICY_VERSION_MINIMUM value "3"`.
