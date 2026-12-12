import { plateId } from "../plate-anchor";
import type { Destination } from "./types";

type Navigate = (destination: Destination) => (() => void) | undefined;
const navigators = new WeakMap<Element, Navigate>();

export function registerCanvasNavigation(element: Element, navigate: Navigate) {
  navigators.set(element, navigate);
  return () => { navigators.delete(element); };
}

export function jumpToCanvas(destination: Destination) {
  const element = document.getElementById("canvas-viewport");
  if (!element) return;
  const cleanup = navigators.get(element)?.(destination);
  if (!cleanup) return;
  return { anchor: plateId(destination.itemId), cleanup };
}
