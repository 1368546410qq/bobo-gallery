import { plateId, revealPlate } from "../plate-anchor";
import { hallPosition } from "./hall-model";
import type { Destination } from "./types";

export const HALL_DESKTOP_QUERY = "(min-width: 768px) and (prefers-reduced-motion: no-preference)";

export function jumpToHall({ itemId, issueId, onArrive, instant }: Destination) {
  const anchor = issueId ?? plateId(itemId);
  const element = document.getElementById(anchor);
  if (!element) return;
  const hall = element.closest<HTMLElement>(".hall-room");
  if (!hall) return { anchor, cleanup: revealPlate(element, onArrive, Boolean(issueId || instant), instant) };
  const viewport = hall.querySelector<HTMLElement>(".hall-viewport")!;
  const track = hall.querySelector<HTMLElement>(".hall-track")!;
  const desktop = window.matchMedia(HALL_DESKTOP_QUERY).matches;
  const travel = Math.max(0, track.scrollWidth - viewport.clientWidth);
  const offset = issueId ? 0 : hallPosition({ left: element.offsetLeft, width: element.offsetWidth }, viewport.clientWidth, travel);
  const behavior = instant || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
  const top = hall.getBoundingClientRect().top + window.scrollY;
  const scroll = () => {
    if (desktop) window.scrollTo({ top: top + offset, behavior });
    else {
      // Set the horizontal position directly so the single vertical scrollend is also
      // the arrival signal. Manual swipes retain the native horizontal snap behavior.
      viewport.scrollTo({ left: offset, behavior: "instant" });
      window.scrollTo({ top: top - 41, behavior });
    }
  };
  return { anchor, cleanup: revealPlate(element, onArrive, Boolean(issueId || instant), instant, {
    top: desktop ? top + offset : top - 41,
    run: scroll,
  }) };
}
