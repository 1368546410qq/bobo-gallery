"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { wallHref, type WallParams } from "./format";
import { wallModes } from "./modes";
import { useHomeWallView, useWall } from "./wall-context";

export function WallFilterLink({ filters, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { filters: WallParams }) {
  const view = useHomeWallView();
  return <Link {...props} href={wallHref({ ...filters, view: view ?? filters.view })} />;
}

export function WallModeToggle() {
  const { mode, switchMode } = useWall();
  if (wallModes.length < 2) return null;

  return (
    <span role="group" aria-label="展示模式" className="wall-modes">
      {wallModes.map(({ id, name, Icon }) => (
        <button
          key={id}
          type="button"
          title={name}
          aria-label={name}
          aria-pressed={id === mode.id}
          onClick={() => switchMode(id)}
        >
          <Icon /> {name}
        </button>
      ))}
    </span>
  );
}
