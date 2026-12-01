// Pure helpers for the PC stats widget (tested in tests/web/pc-stats.test.js).

/** 9.83 → "9.8 GB", 16 → "16 GB". */
export function formatGB(gb) {
  return Number(gb.toFixed(1)) + ' GB';
}

/** The note under the CPU tile (e.g. "Run the agent as administrator…"), or ''. */
export function cpuNote(stats) {
  return (stats && stats.cpu && stats.cpu.note) || '';
}

