# Bombadil adoption investigation

**Decision: defer adoption on this machine. No Bombadil UI property was run.**

The official npm package `@antithesishq/bombadil@0.8.0` installed successfully
in project-local scratch space. Its actual CLI wrapper rejected the host
platform before launching an engine, browser or application request. The
existing Playwright suite remains the maintained browser verification path.

## Observed evidence

Investigation date: 2026-12-02. Host: native Windows, Node `v24.14.1`, platform
`win32`, architecture `x64`.

| Check | Observed result |
| --- | --- |
| Local package install | One package added in 19 seconds; install scripts ignored |
| Installed package version | `0.8.0`, read from metadata; CLI could not report its version |
| Wrapper invocation | `node scratch/phase23-bombadil/node_modules/@antithesishq/bombadil/bin/bombadil.js --version` |
| Actual result | Exit `1`; stderr `bombadil: unsupported platform win32-x64`; empty stdout; no signal/error; 93 ms |
| Wrapper platform table | `linux-x64`, `linux-arm64`, `darwin-arm64` only |
| WSL | `wsl.exe` exists; `wsl --list --quiet` exits `1`, reporting the subsystem is not installed |
| Alternative local runners | `docker`, `rustc`, `cargo` absent from PowerShell `Get-Command` |
| Browser/property execution | Not attempted: official wrapper cannot run on this host |

The installed `bin/bombadil.js` computes its OS/architecture key and rejects
unknown keys before `spawnSync`. The packaged `binaries` directory contains
exactly the three matching executables. This result comes from the official
npm distribution, without platform emulation or a substitute wrapper. Its
README identifies the [official repository](https://github.com/antithesishq/bombadil)
and [release v0.8.0](https://github.com/antithesishq/bombadil/releases/tag/v0.8.0).
These links establish provenance; this investigation inspected the installed
package directly.

The bounded install command was:

```powershell
npm install --prefix scratch/phase23-bombadil --cache scratch/npm-cache --ignore-scripts --no-audit --no-fund --fetch-retries=0 --fetch-timeout=20000 @antithesishq/bombadil@0.8.0
```

The first sandboxed attempt could not create the directory (`EPERM`); the
same authorized project-local command succeeded with filesystem approval.
No global package, WSL distribution, container engine, Rust toolchain, root
dependency, application source, browser configuration or build changed.

## Reproducibility and checksums

Local evidence is in `scratch/phase23-bombadil/capture-wrapper.mjs` and
`scratch/phase23-bombadil/wrapper-result.json`. The capture script invokes the
actual installed wrapper with a 10-second timeout and records host, package
version, exit, stdout/stderr and wrapper SHA-256. Scratch installation and
cache files are local evidence, not maintained dependencies.

- Tarball: `https://registry.npmjs.org/@antithesishq/bombadil/-/bombadil-0.8.0.tgz`
- npm integrity: `sha512-BVMjC4vDR2wOhSS0uWMiS3KqVWb8Y9BdN+KiJwBSXi7+vZ5HkLkBfTCk83Dal5E0Evb3wSOT46SFxLgNCGXbmQ==`
- Wrapper SHA-256: `37695e63a9ec1c39337cfccb3b50e73b39282f69d0f6ba6415bb4189d7c35ce0`
- Scratch lockfile SHA-256: `db652d75053bed72b7729308acdee9251a0dac137baf89e18071e1c5cd636cc5`

The scratch manifest contains npm's default caret range, but installed metadata
and the lock entry are exactly `0.8.0`. Repeat with the explicit version above.

## Future bounded experiment — not implemented or tested

A supported Linux x64/arm64 or macOS arm64 runner is required before assessing
whether exploration adds useful coverage beyond Playwright. Verify that
runner's CLI help and official property API before writing executable specs;
no speculative runnable configuration is included here.

Have the environment owner start the existing provider-disabled production
test service. Use synthetic CSV/reviewer fixtures, empty provider keys and both
model IDs, disabled generation and reference lookup, local-only navigation and
an external-traffic rejection rule. Retain ordinary validation and quotas.

Limit the first exploration with a hard **30-second outer process deadline**,
a recorded seed and a small fixed action count supported by the verified CLI.
Capture exact command, version, seed, actions, logs and any shrunk trace. A
timeout is incomplete and cannot establish a property. Stop after that attempt
and compare its value with Playwright before revisiting adoption.

| Candidate property | State/actions | Required observable invariant | Actual status |
| --- | --- | --- | --- |
| Disabled stages | Fresh context, keyboard/mouse navigation, blocked later-stage activation | Review/Results/Report remain gated by prerequisites; blocked activation never exposes a report | Untested with Bombadil |
| Stale sign-off | Evaluate synthetic A, sign, navigate, replace with B and evaluate again | Same evaluation preserves entered sign-off; new evaluation clears it and requires complete sign-off before export | Untested with Bombadil |
| Recovery | Malformed then valid CSV; controlled narrative HTTP/stream failure and explicit retry | Invalid input never enables evaluation; valid replacement recovers; failed narration leaves computed verdicts unchanged; retry restores draft without duplicate extraction | Untested with Bombadil |

These are proposed observation targets. No explored states, successful UI
runs, shrunk counterexamples, Bombadil coverage or formal guarantee is claimed.
This investigation establishes the platform constraint and defers adoption.
