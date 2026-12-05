import type { LayoutEngine } from "../../contracts/Layout";
import { ColaLayoutEngine } from "./colaLayout";
import { D3LayoutEngine } from "./d3Layout";
import { ForceLayoutEngine } from "./forceLayout";


export const ENGINES: LayoutEngine[] = [
  new ForceLayoutEngine(),
  new D3LayoutEngine(),
  new ColaLayoutEngine()
];

export const DEFAULT_ENGINE_ID = 'cola';