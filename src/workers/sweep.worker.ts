/// <reference lib="webworker" />

/**
 * Dedicated Web Worker running Monte Carlo sweeps off the main UI thread.
 * Supports incremental progress reporting and cooperative cancellation.
 */

import {
  COMPARISON_P_EVE_GRID,
  DETECTION_K_GRID,
  KEY_RATE_ERROR_GRID,
  P_EVE_GRID,
  buildAsymptoticRateCurve,
  runDetectionSweepPoint,
  runKeyRateSweepPoint,
  runQberSweepPoint,
  runStrategyComparisonPoint,
  type DetectionSweepPoint,
  type KeyRateSweepPoint,
  type QberSweepPoint,
  type StrategyComparisonPoint,
  type SweepConfig,
  type SweepResult,
} from '../lib/stats';

export type SweepWorkerRequest =
  | { type: 'start'; runId: number; config: SweepConfig }
  | { type: 'cancel'; runId: number };

export type SweepWorkerResponse =
  | {
      type: 'progress';
      runId: number;
      completed: number;
      total: number;
      label: string;
    }
  | { type: 'complete'; runId: number; result: SweepResult }
  | { type: 'cancelled'; runId: number }
  | { type: 'error'; runId: number; message: string };

let cancelledRunId: number | null = null;

function isCancelled(runId: number): boolean {
  return cancelledRunId === runId;
}

self.onmessage = (event: MessageEvent<SweepWorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'cancel') {
    cancelledRunId = msg.runId;
    return;
  }

  if (msg.type !== 'start') return;

  const { runId, config } = msg;
  if (cancelledRunId === runId) {
    cancelledRunId = null;
  }

  try {
    const startedAt = performance.now();
    const totalSteps =
      P_EVE_GRID.length +
      KEY_RATE_ERROR_GRID.length +
      DETECTION_K_GRID.length +
      COMPARISON_P_EVE_GRID.length;
    let completed = 0;

    const postProgress = (label: string) => {
      const payload: SweepWorkerResponse = {
        type: 'progress',
        runId,
        completed,
        total: totalSteps,
        label,
      };
      self.postMessage(payload);
    };

    const qberSweep: QberSweepPoint[] = [];
    for (const pEve of P_EVE_GRID) {
      if (isCancelled(runId)) {
        self.postMessage({ type: 'cancelled', runId } satisfies SweepWorkerResponse);
        return;
      }
      postProgress(`QBER vs pEve (${Math.round(pEve * 100)}%)`);
      qberSweep.push(
        runQberSweepPoint(
          pEve,
          config.qberTrialsPerPoint,
          config.qberNumQubits,
          config.eveStrategy,
          config.baseSeed,
        ),
      );
      completed++;
    }

    const keyRateCurve = buildAsymptoticRateCurve(0.15, 0.0025);
    const keyRateMeasured: KeyRateSweepPoint[] = [];
    for (const channelError of KEY_RATE_ERROR_GRID) {
      if (isCancelled(runId)) {
        self.postMessage({ type: 'cancelled', runId } satisfies SweepWorkerResponse);
        return;
      }
      postProgress(`Key rate vs QBER (e=${(channelError * 100).toFixed(1)}%)`);
      keyRateMeasured.push(
        runKeyRateSweepPoint(
          channelError,
          config.keyRateTrialsPerPoint,
          config.keyRateNumQubits,
          config.baseSeed,
        ),
      );
      completed++;
    }

    const detectionSweep: DetectionSweepPoint[] = [];
    for (const k of DETECTION_K_GRID) {
      if (isCancelled(runId)) {
        self.postMessage({ type: 'cancelled', runId } satisfies SweepWorkerResponse);
        return;
      }
      postProgress(`Detection prob (k=${k})`);
      detectionSweep.push(
        runDetectionSweepPoint(k, config.detectionTrialsPerPoint, config.baseSeed),
      );
      completed++;
    }

    const strategyComparison: StrategyComparisonPoint[] = [];
    for (const pEve of COMPARISON_P_EVE_GRID) {
      if (isCancelled(runId)) {
        self.postMessage({ type: 'cancelled', runId } satisfies SweepWorkerResponse);
        return;
      }
      postProgress(`Strategy comparison (pEve=${Math.round(pEve * 100)}%)`);
      strategyComparison.push(
        runStrategyComparisonPoint(
          pEve,
          config.comparisonTrialsPerPoint,
          config.comparisonNumQubits,
          config.baseSeed,
        ),
      );
      completed++;
    }

    postProgress('Done');
    const result: SweepResult = {
      config,
      qberSweep,
      keyRateCurve,
      keyRateMeasured,
      detectionSweep,
      strategyComparison,
      elapsedMs: Math.round(performance.now() - startedAt),
    };

    self.postMessage({ type: 'complete', runId, result } satisfies SweepWorkerResponse);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    self.postMessage({ type: 'error', runId, message } satisfies SweepWorkerResponse);
  }
};
