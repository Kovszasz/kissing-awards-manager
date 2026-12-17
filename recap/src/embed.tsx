import { createRef } from "react";
import { createRoot } from "react-dom/client";
import { StoryPlayer, type Controls } from "./StoryPlayer";
import type { Recap } from "./model";
import type { LoadAsset } from "./Media";

export function mountPreview(element: HTMLElement, loadAsset: LoadAsset) {
  const root = createRoot(element);
  const player = createRef<Controls>();
  return {
    update(config: Recap) {
      root.render(<StoryPlayer ref={player} config={config} loadAsset={loadAsset} embedded />);
    },
    show(id: string) {
      player.current?.show(id);
    },
    destroy() {
      root.unmount();
    },
  };
}
