import { ENGINES } from '../contracts/Layout';
import { handleLayoutRequest } from './handleLayoutRequest';
import type { LayoutRequest } from './workerLayoutEngine';

const ctx = self as unknown as Worker;

ctx.onmessage = async (ev: MessageEvent<LayoutRequest>) => {
  ctx.postMessage(await handleLayoutRequest(ev.data, ENGINES));
};