# Building and Testing KJV Truth

## Prerequisites

- **Lazarus IDE** (tested with Lazarus 4.8 / LCL 3.8) and **Free Pascal Compiler (FPC 3.2.2)**.
- Only standard packages shipped with Lazarus are required (`LCL`, `SynEdit`, `SynEditDsgn`, `LazControls`, `LazControlDsgn`). No third-party Online Package Manager installs are needed.

---

## Building in the Lazarus IDE

1. Open `KJVTruth.lpi` in Lazarus.
2. Choose **Run → Build** (`Shift+F9`) to compile `KJVTruth.exe`.
3. Choose **Run → Run** (`F9`) to launch the application.

---

## Building from the Command Line (Windows / PowerShell)

```powershell
# Clean build of the desktop application
C:\lazarus\lazbuild.exe -B KJVTruth.lpi
```

This produces `KJVTruth.exe` in the repository root. Keep `KJV.txt` and `cross_references.txt` in the same directory as `KJVTruth.exe`.

---

## Running the Automated Tests & Accuracy Verification

### 1. Build and run the Pascal test suite

```powershell
New-Item -ItemType Directory -Force tests\lib | Out-Null
C:\lazarus\fpc\3.2.2\bin\i386-win32\ppcx64.exe -B -MObjFPC -Scghi -O2 -Fusrc -FUtests\lib -FEtests tests\KJVTruthTests.lpr
.\tests\KJVTruthTests.exe .\KJV.txt
```

### 2. Run the independent regular-expression verification

```powershell
powershell -NoProfile -File tests\verify_counts.ps1
```

Expected output ends with:
- `132 checks, 0 failures` (from `KJVTruthTests.exe`)
- `35 independent comparisons, 0 mismatches` (from `verify_counts.ps1`)

The full output of the latest clean build and verification run is recorded in [docs/BUILD_LOG.txt](docs/BUILD_LOG.txt).
