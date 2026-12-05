import { vi } from 'vitest';

// W Node i jsdom nie ma Web Workera - silniki liczą w bieżącym wątku.
vi.mock('../layout/engines/workerLayoutEngine.ts', async () => {
  const { ENGINES } = await import('../contracts/Layout');
  class WorkerLayoutEngine {
    id: string;
    name: string;
    constructor(id: string, name: string) {
      this.id = id;
      this.name = name;
    }
    computeLayout(...args: Parameters<(typeof ENGINES)[number]['computeLayout']>) {
      return ENGINES.find((e) => e.id === this.id)!.computeLayout(...args);
    }
  }
  return { WorkerLayoutEngine, layoutWorker: { warmUp() {} } };
});