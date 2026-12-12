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
    <span role="group" aria-label="展示模式" className="flex shrink-0 items-center gap-1">
      {wallModes.map(({ id, name, Icon }) => (
        <button
          key={id}
          type="button"
          title={name}
          aria-label={name}
          aria-pressed={id === mode.id}
          className={`grid h-7 w-7 place-items-center outline-offset-2 focus-visible:outline focus-visible:outline-vermilion ${id === mode.id ? "text-bone" : "text-bone-dim hover:text-bone"}`}
          onClick={() => switchMode(id)}
        >
          <Icon />
        </button>
      ))}
    </span>
  );
}

export function ScreeningButton() {
  const { startScreening } = useWall();
  return <button type="button" className="bar-quiet shrink-0" onClick={() => startScreening()} aria-label="开始放映">放映</button>;
}
