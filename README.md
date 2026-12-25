# BB84 QKD Lab (QubitLock)

**BB84 QKD Lab** is a fully client-side TypeScript + React web application that simulates the BB84 Quantum Key Distribution (QKD) protocol with an active eavesdropper (Eve) and executes the complete post-processing pipeline—sifting, QBER estimation, 4-pass Cascade error correction, finite-key length budgeting, and Toeplitz-matrix privacy amplification—directly in the browser. Every calculation runs as deterministic pure functions in `src/lib/` backed by a seeded `mulberry32` PRNG, heavy Monte Carlo parameter sweeps execute in a cancellable Web Worker, and results are independently cross-checked against real quantum circuits in **Qiskit + AerSimulator** (`qiskit/bb84_qiskit.ipynb`).

---

## What Is BB84?

BB84 (Bennett & Brassard, 1984) enables two parties—**Alice** and **Bob**—to establish a shared secret key over an untrusted quantum channel plus a public, authenticated classical channel.

1. **Quantum transmission:** For each qubit, Alice randomly selects a bit (`0` or `1`) and a basis—rectilinear **Z (+)** (`|0⟩`, `|1⟩`) or diagonal **X (×)** (`|+⟩`, `|−⟩`)—and transmits that single qubit to Bob.
2. **Random measurement:** Bob independently chooses a random basis (**Z** or **X**) for each qubit. Matching Alice's basis recovers her exact bit (absent noise or eavesdropping); the wrong basis produces a random 50/50 outcome.
3. **Sifting:** Over the public classical channel, Alice and Bob reveal *only their basis choices* (never bit values), keeping the ~50% of positions where bases matched and discarding the rest.
4. **Why Eve gets caught:** An eavesdropper (**Eve**) does not know Alice's basis before measuring, so she guesses (**Z** or **X**). On the ~50% of intercepted qubits where Eve picks the wrong basis, measurement **collapses** the qubit into Eve's basis, erasing Alice's state. When Bob later measures in Alice's true basis, he gets the wrong bit 50% of the time—injecting an expected **25% QBER** on intercepted sifted bits (`0.5 × 0.5 = 0.25`). By revealing a random subset of check bits, Alice and Bob abort whenever estimated QBER exceeds **11%**.

---

## Features

- **Real-amplitude Quantum Core (`src/lib/`)** — normalized `[a, b]` state vectors, projective measurement with real collapse, seeded `mulberry32` PRNG (zero `Math.random`), and reproducible sessions.
- **Eavesdropper Strategies** — `intercept-resend-random` (P0) with `pEve ∈ [0, 1]` and `fixed-Z` (P1) exhibiting Z/X basis-resolved QBER asymmetry.
- **Full Post-Processing Pipeline** — basis sifting, random check-bit removal, 4-pass **Cascade** interactive error correction with backtracking and 32 consecutive clean confirmation checks, **Toeplitz-matrix** universal hashing over GF(2), and finite-key length budgeting (`ε = 1e-6`).
- **3-Column Simulator UI** — presets (`Ideal`, `Noisy fiber (e=2%)`, `Full attack`, `Partial attack (50%)`, `Attack in noise`), `N = 32..4096` controls, paginated colorblind-safe timeline table (Okabe-Ito palette + explicit text labels), `ACCEPT`/`ABORT` verdict banner, `11%` QBER gauge, key funnel with `leakEC`, and grouped hex final key with copy button.
- **Visual Explainers** — step mode (`Play/Pause/Prev/Next`, `0.5×–4×` speed, `Next Eve`/`Next Error`), SVG **Bloch X–Z circle** (before/after Eve + Bob's measurement axis), animated **basis-reconciliation** column sweep, `"Why was Eve caught?"` auto-explainer, and live **One-Time-Pad (OTP)** UTF-8 encrypt/decrypt demo.
- **Monte Carlo Lab (Web Worker)** — cancellable background sweeps with progress bar and four Recharts plots:
  1. Mean QBER vs `pEve` (`±1σ` error bars, `0.25·pEve` theory line, `11%` threshold)
  2. Secret key rate vs QBER (asymptotic `r(Q)` curve vs measured Stage 2 finite-key points)
  3. Eve detection probability `1 − (0.75)^k` vs check bits `k`
  4. Eve strategy comparison (`intercept-resend-random` vs `fixed-Z`, overall + Z/X QBER)
- **Independent Qiskit Verification (`qiskit/bb84_qiskit.ipynb`)** — real `QuantumCircuit` implementation with `X`/`H` gates and mid-circuit Eve measurement on `AerSimulator`, runnable locally or in Google Colab.
- **Sharing, Exports, Accessibility & CI** — shareable URL encoding all parameters + seed, JSON & CSV exports, dark/light theme toggle, 360px responsive layout, ARIA labels + keyboard focus rings, and GitHub Actions CI (`npm test` + `npm run build`).

---

## Screenshots

### Web App (`N = 2048`)

#### Ideal Run (`pEve = 0`, `e = 0`)
![Ideal BB84 run showing ACCEPT verdict, 0% QBER, and full established key](docs/screenshots/ideal-run.png)

#### Full Attack Run (`pEve = 100%`, `e = 0`)
![Full intercept-resend attack showing ABORT verdict and ~22.2% sample QBER](docs/screenshots/full-attack-run.png)

#### Key Funnel & Finite-Key Budget (`Noisy fiber, e = 2%`)
![Key funnel graphic showing N to sifted to check to Cascade to final secret key with leakEC](docs/screenshots/key-funnel.png)

#### Monte Carlo Lab Charts (Web Worker Sweeps)
![Lab & Charts view featuring Mean QBER vs pEve, Secret Key Rate vs QBER, Eve Detection Probability, and Strategy Comparison](docs/screenshots/qber-vs-eve-chart.png)

#### One-Time-Pad Demo & "Why Was Eve Caught?"
![One-time-pad UTF-8 encrypt/decrypt demo consuming final secret key bits alongside Eve explainer](docs/screenshots/otp-demo.png)

### Qiskit Circuit Cross-Check (`qiskit/bb84_qiskit.ipynb`)

#### Single-Qubit Circuit Diagram (Mid-Circuit Eve Measurement)
![Qiskit circuit diagram showing Alice |-> preparation, Eve Z-basis mid-circuit measurement, and Bob X-basis measurement](docs/screenshots/qiskit-circuit.png)

#### Measurement-Count Histogram (`N = 2048`)
![Qiskit histogram comparing sifted (AliceBit, BobBit) counts for Eve 0%, 50%, and 100%](docs/screenshots/qiskit-histogram.png)

#### QBER vs Eve Plot (`Qiskit AerSimulator`)
![Qiskit QBER vs Eve plot overlaid with theoretical 0.25*pEve line and 11% threshold](docs/screenshots/qiskit-qber-vs-eve.png)

---

## Architecture & Folder Structure

```text
+-------------------------------------------------------------------+
|                         React UI (src/components)                 |
|  Simulator Tab          Explainers Tab            Lab & Charts    |
|  - ControlsPanel        - Step Mode + Log         - LabCharts (4) |
|  - ProtocolTimeline     - BlochCircle (SVG)       - Progress/Stop |
|  - ResultsPanel         - BasisReconciliation     - Export JSON/  |
|                         - Eve Explainer + OTP       CSV + URL     |
+---------------+-----------------------------------+---------------+
                |                                   |
                | pure function calls               | postMessage
                v                                   v
+-------------------------------+   +-------------------------------+
|       src/lib/ (pure TS)      |   |  src/workers/sweep.worker.ts  |
|  rng -> quantum -> eve        |   |  - QBER vs pEve (50x/pt)      |
|      -> sifting -> qber       |<--|  - Key rate vs QBER (Stage 2) |
|      -> protocol (runSession) |   |  - Detection 1 - (0.75)^k     |
|      -> cascade (EC)          |   |  - Strategy comparison (Z/X)  |
|      -> keyrate (Qup, l, r)   |   +-------------------------------+
|      -> privacy (Toeplitz)    |
|      -> explainers, stats     |   +-------------------------------+
+-------------------------------+   |   qiskit/bb84_qiskit.ipynb    |
                ^                   |  Independent Python + Qiskit  |
                +--- cross-check ---|  AerSimulator circuits        |
                                    +-------------------------------+
```

```text
QubitLock/
├── .github/workflows/ci.yml        # GitHub Actions CI (npm ci, test, build)
├── docs/screenshots/               # Web app (N=2048) & Qiskit PNG plots
├── qiskit/
│   ├── bb84_qiskit.ipynb           # Executed Qiskit BB84 notebook (Colab-ready)
│   └── requirements.txt            # Isolated Python dependencies
├── src/
│   ├── components/
│   │   ├── BasisReconciliation.tsx # Animated sifting column sweep
│   │   ├── BlochCircle.tsx         # SVG X-Z great-circle state diagram
│   │   ├── ControlsPanel.tsx       # Presets, sliders, Eve strategy, seed
│   │   ├── ExplainersView.tsx      # Step mode, Eve explainer, OTP demo
│   │   ├── LabCharts.tsx           # Web Worker UI + 4 Recharts plots
│   │   ├── ProtocolTimeline.tsx    # Paginated colorblind-safe qubit table
│   │   └── ResultsPanel.tsx        # Verdict, QBER gauge, funnel, hex key
│   ├── lib/
│   │   ├── cascade.ts              # 4-pass Cascade EC + confirmation
│   │   ├── eve.ts                  # Random Z/X and fixed-Z intercept-resend
│   │   ├── explainers.ts           # Bloch mapping, step log, explainer, OTP
│   │   ├── keyrate.ts              # h(p), asymptotic r(Q), finite-key l
│   │   ├── privacy.ts              # Toeplitz universal hashing over GF(2)
│   │   ├── protocol.ts             # runSession & runFullSession
│   │   ├── qber.ts                 # QBER estimate, verdict, theory formula
│   │   ├── quantum.ts              # Real amplitudes, encode, projective measure
│   │   ├── rng.ts                  # Seeded mulberry32 PRNG utilities
│   │   ├── sifting.ts              # Basis match sifting & check-bit removal
│   │   └── stats.ts                # Presets, hex, sweeps, URL codec, exports
│   ├── workers/
│   │   └── sweep.worker.ts         # Background Monte Carlo sweep worker
│   ├── App.tsx                     # Tabs, theme toggle, exports, share URL
│   ├── index.css                   # Tailwind v4 + light theme + focus styles
│   └── main.tsx                    # React entry point
├── tests/
│   ├── explainers.test.ts          # Bloch, step log, explainer, OTP tests
│   ├── postprocessing.test.ts      # Cascade (400 runs), Toeplitz PA, keyrate
│   ├── protocol.test.ts            # QBER stats, determinism, check removal
│   ├── quantum.test.ts             # Basis encoding, 10k superposition, collapse
│   └── stats.test.ts               # Hex, presets, URL, sweeps, CSV/JSON
├── .gitignore
├── LICENSE                         # MIT License
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## How Each Result Is Computed

- **Quantum encoding & measurement (`quantum.ts`):**
  Real-amplitude eigenstates `Z0 = [1, 0]`, `Z1 = [0, 1]`, `X0 = [1/√2, 1/√2]`, `X1 = [1/√2, −1/√2]`. Measurement computes `p0 = |⟨b0|ψ⟩|²` (clamped to `[0, 1]`), samples `bit = rng() < p0 ? 0 : 1`, and collapses the state to the outcome's eigenstate.
- **Sifting & check-bit removal (`sifting.ts`):**
  Keeps indices where `aliceBasis === bobBasis` (~`N/2` bits). Randomly draws `k = round(checkFraction × |sifted|)` indices (default `checkFraction = 0.25`), reveals them for QBER estimation, and **permanently removes** them from the remaining raw key (`n = |sifted| − k`).
- **QBER & abort verdict (`qber.ts`):**
  `Qest = checkErrors / k`. Under random intercept-resend (`pEve`) and independent channel bit-flip noise (`e`):
  ```text
  Q = e + 0.25 * pEve * (1 - 2e)
  ```
  Outputs `ABORT` if `Qest > 0.11` (or `k = 0`), else `ACCEPT`.
- **Cascade error correction (`cascade.ts`):**
  Runs 4 passes with `k1 = max(4, ceil(0.73 / Qest))` doubling each pass (passes skipped if `Qest = 0`), using seeded Fisher-Yates shuffles for passes 2–4. Parity mismatches trigger binary search (left-half parity disclosed from Alice, right half implied) and backtrack into earlier blocks reusing already-disclosed parities. Ends with a confirmation step requiring **32 consecutive clean random-subset parity checks**. Every disclosed parity bit counts toward `leakEC`.
- **Finite-key length & asymptotic rate (`keyrate.ts`):**
  With binary entropy `h(p) = −p log₂(p) − (1−p) log₂(1−p)` and default `ε = 1e-6`:
  ```text
  Qup = Qest + sqrt(ln(1/ε) / (2k))
  l   = floor( n * (1 - h(min(0.5, Qup))) - leakEC - 2 * log2(1/ε) )
  ```
  If `l ≤ 0`, no key is emitted (`"key too short / too noisy"`). The asymptotic Shor-Preskill rate is `r(Q) = max(0, 1 − 2·h(Q))`, reaching `0` at `Q ≈ 0.1100`.
- **Privacy amplification (`privacy.ts`):**
  Generates a public Toeplitz seed of `n + l − 1` uniform random bits defining the `l × n` GF(2) matrix `T[i][j] = seed[i + (n − 1 − j)]`, and computes `y = T·x mod 2` for both Alice and Bob.

### Important Operational Notes

- **Small `N` (e.g., `N = 512`) typically yields no key:** After ~50% sifting and 25% check-bit removal, only `n ≈ 192` raw bits remain with `k ≈ 64` check bits. The finite-key Hoeffding margin `sqrt(ln(1/1e-6)/(2×64)) ≈ 0.33` drives `h(Qup)` near `0.91`, so `n·(1 − h(Qup)) − leakEC − 39.9 ≤ 0` and the app safely reports `"key too short / too noisy"`. Use `N ≥ 2048` (or `4096` for noisy fibers) to extract positive finite-size keys.
- **Cascade confirmation can leak more than 32 bits:** Confirmation requires **32 consecutive clean** random-subset parity checks. If a residual error is detected mid-streak, Cascade performs a binary search over the subset (leaking `⌈log₂(|subset|)⌉` additional parity bits), flips Bob's bit, cascades back into earlier passes, and resets the clean-check streak to `0`—so total confirmation leakage can exceed 32 bits whenever hidden errors exist (including rare runs where `Qest = 0` skipped the 4 passes).

---

## Verification Table (Web App + Qiskit)

### Web App — 200 Seeded Sessions per Row (`N = 2048`, `checkFraction = 0.25`, `e` as noted)

| Scenario | Parameters | Expected QBER | Web App Mean QBER | Diff | Z-basis QBER | X-basis QBER | Abort Rate |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| No Eve, noiseless | `pEve = 0, e = 0` | `0.00%` | `0.000%` | `0.000%` | `0.00%` | `0.00%` | `0.0%` |
| Eve 50% (random) | `pEve = 0.5, e = 0` | `12.50%` | `12.546%` | `+0.046%` | `12.46%` | `12.71%` | `71.5%` |
| Eve 100% (random) | `pEve = 1, e = 0` | `25.00%` | `24.983%` | `-0.017%` | `25.02%` | `25.17%` | `100.0%` |
| Noise-only (`e = 3%`) | `pEve = 0, e = 0.03` | `3.00%` | `2.892%` | `-0.108%` | `2.90%` | `2.94%` | `0.0%` |
| Combined | `pEve = 0.5, e = 0.03` | `14.75%` | `14.616%` | `-0.134%` | `14.66%` | `14.80%` | `96.5%` |
| Fixed-Z (`pEve = 100%`) | `pEve = 1, e = 0, fixed-Z` | `25.00%` | `24.995%` | `-0.005%` | `0.00%` | `50.04%` | `100.0%` |

### Web App vs Qiskit `AerSimulator` Cross-Check (`N = 2048`, `e = 0`, `seed = 20261223`)

| `pEve` | Theory (`0.25·pEve`) | Web App (200-run mean) | Qiskit (1 run, real circuits) | Sifted / Errors (Qiskit) | `\|Qiskit − Web\|` | Qiskit Verdict |
| ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `0%` | `0.00%` | `0.000%` | `0.000%` | `1012 / 0` | `0.000%` | `ACCEPT` |
| `50%` | `12.50%` | `12.546%` | `12.724%` | `1006 / 128` | `0.178%` | `ABORT` |
| `100%` | `25.00%` | `24.983%` | `24.523%` | `995 / 244` | `0.460%` | `ABORT` |

---

## How to Run Locally

### Web App

```bash
git clone https://github.com/srinidhi25102006/QubitLock.git
cd QubitLock
npm install
npm run dev      # Start Vite dev server
npm test         # Run Vitest unit & statistical suite (47 tests)
npm run build    # TypeScript strict check (tsc --noEmit) + production build
```

### Qiskit Notebook (Local Python venv)

```bash
cd qiskit
python -m venv .venv
# Windows: .venv\Scripts\activate   |   macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
jupyter nbconvert --to notebook --execute --inplace bb84_qiskit.ipynb
```

### Qiskit Notebook (Google Colab)

Upload `qiskit/bb84_qiskit.ipynb` to [Google Colab](https://colab.research.google.com/), uncomment the `%pip install` line in cell 1, and choose **Runtime → Run all**.

---

## Limitations

- **Simulation only:** Runs strictly on classical hardware using real-amplitude 2D vectors (web app) or `AerSimulator` (Qiskit); does not interface with physical quantum optics.
- **Simplified bit-flip channel noise:** Channel noise is modeled as an independent classical bit flip on Bob's measurement outcome with probability `e`, rather than full depolarizing, amplitude-damping, or photon-loss channels.
- **Educational finite-key formula:** The length expression `l = floor(n·(1 − h(Qup)) − leakEC − 2·log₂(1/ε))` with a Hoeffding bound is a pedagogical approximation, **not** a composable security proof against coherent/general attacks.
- **Authenticated classical channel assumed:** Basis announcements, check-bit reveals, Cascade parities, and Toeplitz seeds assume a pre-authenticated public classical channel (no man-in-the-middle impersonation defense).
- **No photon-number-splitting or side-channel attacks:** Photon-number-splitting (PNS) attacks on weak coherent pulses, detector blinding, dead-time exploits, and basis-efficiency mismatches are not modeled.

---

## References

1. C. H. Bennett and G. Brassard, *"Quantum cryptography: Public key distribution and coin tossing,"* Proceedings of IEEE International Conference on Computers, Systems and Signal Processing, pp. 175–179, Bangalore, India, 1984.
2. P. W. Shor and J. Preskill, *"Simple proof of security of the BB84 quantum key distribution protocol,"* Physical Review Letters, vol. 85, no. 2, pp. 441–444, 2000.
3. G. Brassard and L. Salvail, *"Secret-key reconciliation by public discussion,"* Advances in Cryptology — EUROCRYPT ’93, LNCS 765, pp. 410–423, 1994.

---

## AI Tools Acknowledgement

This project was developed with assistance from **Google Antigravity** (AI coding assistant) for scaffolding, TypeScript/React implementation, Qiskit notebook authoring, automated Vitest statistical testing, headless-browser verification, and documentation drafting. All mathematical formulas, quantum-state simulations, statistical tolerances, Qiskit circuit cross-checks, screenshots, and builds were executed and verified locally against exact outputs in this repository.

---

## License

Released under the [MIT License](LICENSE).
