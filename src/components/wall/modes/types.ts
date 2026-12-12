import type { ComponentType } from "react";

export type JumpOptions = { issueId?: string; onArrive?: () => void; instant?: boolean };
export type Destination = JumpOptions & { itemId: string };

type JumpResult = { anchor: string; cleanup?: () => void };

export type WallMode = {
  id: string;
  name: string;
  Icon: ComponentType;
  Render: ComponentType;
  usesInfiniteScroll: boolean;
  observesOwnEnd?: boolean;
  usesSideIndex: boolean;
  needsFullIndex: boolean;
  /** Opt into the document viewport observer. Other modes can report their own current ID. */
  observesPlateAnchors?: boolean;
  /** Runs after the active mode has committed the data needed for the destination. */
  jumpTo: (destination: Destination) => JumpResult | undefined;
};
