/**
 * Draws the room off the page's main thread (see createRoomRenderer in Room.tsx), so however long
 * a frame takes, the page stays free for scrolling, hovering and clicking. The page sends the
 * canvases once, then the size and each frame's state; after each frame it gets back where the
 * koi can show, for its own koi layer.
 */
import { createRoomRenderer, type FrameState } from "./Room";

type Message =
  | { type: "init"; canvas: OffscreenCanvas; bloom: OffscreenCanvas }
  | { type: "resize"; W: number; H: number; S: number; phone: boolean }
  | { type: "draw"; state: FrameState };

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<Message>) => void) | null;
  postMessage: (message: unknown, transfer: Transferable[]) => void;
};

let renderer: ReturnType<typeof createRoomRenderer> | null = null;

scope.onmessage = (e) => {
  const m = e.data;
  if (m.type === "init") {
    renderer = createRoomRenderer(m.canvas, m.bloom, () => new OffscreenCanvas(1, 1));
  } else if (m.type === "resize") {
    renderer?.resize(m.W, m.H, m.S, m.phone);
  } else if (m.type === "draw" && renderer) {
    const t0 = performance.now();
    const at = renderer.draw(m.state).slice();
    scope.postMessage({ type: "drawn", koiAt: at, time: m.state.time, took: performance.now() - t0 }, [at.buffer]);
  }
};
