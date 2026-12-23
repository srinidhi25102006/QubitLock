export default function App() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <div className="max-w-xl w-full rounded-xl border border-slate-800 bg-slate-900/70 p-8 shadow-xl">
        <h1 className="text-2xl font-semibold tracking-tight text-sky-400">
          BB84 QKD Lab
        </h1>
        <p className="mt-2 text-sm text-slate-300">
          Stage 1 complete: quantum model, seeded PRNG, Eve intercept-resend,
          sifting, QBER estimation, and protocol core are implemented and tested
          under <code className="text-sky-300">src/lib/</code>.
        </p>
      </div>
    </main>
  );
}
