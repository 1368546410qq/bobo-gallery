import type { GameAsset } from "../assets";
import type { GamePointer, GameProgram } from "../runtime";
import { SCORE_RULES } from "@/lib/play/scoring";
import { createMergePhysics, HEIGHT, WARNING_Y, WIDTH, type Ball } from "./physics";
import { chainMultiplier, createChain, POWERS, type Power } from "./mechanics";
import { FEEDBACK, MERGE, type MergeMode } from "./tuning";

export type MergeStats = { highest: number; maxChain: number; merges: number; drops: number; powers: number; largest: number; cleared: number };
export type MergeHud = MergeStats & {
  next: number; held: number | null; canHold: boolean; warning: boolean; energy: number; multiplier: number;
  selected: Power | null; leftHand: boolean; act: (action: "hold" | "clear" | Power) => void;
};

const HAIR = "#2a2723";
const BONE = "#f2ede4";
const VERMILION = "#c8452f";

const blend = (a: number, b: number, t: number) => a + (b - a) * t;

function outline(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();
}

function drawBall(ctx: CanvasRenderingContext2D, asset: GameAsset, x: number, y: number, radius: number, angle = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.drawImage(asset.bitmap, -radius, -radius, radius * 2, radius * 2);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.lineWidth = Math.max(1.5, radius * 0.046);
  ctx.strokeStyle = asset.color;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, radius - 2, Math.PI * 1.13, Math.PI * 1.48);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#f2ede48c";
  ctx.stroke();
  ctx.restore();
}

function drawCabinet(ctx: CanvasRenderingContext2D, zen: boolean) {
  const glass = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  glass.addColorStop(0, zen ? "#171613" : "#282019");
  glass.addColorStop(.43, zen ? "#12110f" : "#151513");
  glass.addColorStop(1, "#0d1111");
  ctx.fillStyle = glass;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.beginPath();
  for (let y = 100; y < HEIGHT; y += 40) { ctx.moveTo(10, y); ctx.lineTo(WIDTH - 10, y); }
  ctx.strokeStyle = "#dfad6720";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = "#d4a16685";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(1, 6); ctx.lineTo(1, HEIGHT - 1); ctx.lineTo(WIDTH - 1, HEIGHT - 1); ctx.lineTo(WIDTH - 1, 6); ctx.stroke();
}

export function makeMergeProgram(showHud: (hud: MergeHud) => void, { names, mode, onDiscover, onAssets }: {
  names: readonly string[]; mode: MergeMode; onDiscover: (level: number) => void; onAssets: (assets: GameAsset[]) => void;
}): GameProgram {
  const scoreRule = SCORE_RULES[mode === "daily" ? "merge-daily" : "merge"];
  return {
    width: WIDTH, height: HEIGHT, assetPixels: 300, maxDurationMs: mode === "zen" ? undefined : scoreRule.maxMs,
    create(assets, controls, _set, random) {
      const game = createMergePhysics(assets.length, random, mode);
      onAssets(assets);
      const chain = createChain();
      const stats: MergeStats = { highest: -1, maxChain: 0, merges: 0, drops: 0, powers: 0, largest: 0, cleared: 0 };
      const discovered = new Set<number>();
      let score = 0, highest = -1, warning = false, urgent = false;
      let pointer: { id: number; startY: number; y: number; touch: boolean } | null = null;
      const keys = new Set<string>();
      let keySpeed: number = MERGE.keySpeed;
      let energy = 0, selected: Power | null = null, hover: Ball | undefined, active = true;
      let leftHand = controls.settings.leftHand;
      const multiplier = () => chainMultiplier(chain.size);
      const syncHud = () => showHud({ ...stats, highest, maxChain: chain.max, drops: game.drops,
        next: game.next, held: game.held, canHold: game.canHold, warning, energy, multiplier: multiplier(), selected, leftHand, act });
      syncHud();

      function drop() {
        const drops = game.drops;
        game.requestDrop();
        if (drops !== game.drops) { noteDrop(); syncHud(); }
      }

      function noteDrop() {
        // The smallest level enters via the launcher and cannot be obtained by merging.
        if (game.lastDroppedLevel === 0 && !discovered.has(0)) {
          discovered.add(0);
          onDiscover(0);
        }
      }

      function discover(level: number) {
        if (discovered.has(level)) return;
        discovered.add(level);
        onDiscover(level);
        controls.juice.floatText(WIDTH / 2, WARNING_Y + 36, `新解锁 · 等级 ${level + 1} · 〈${names[level] ?? "标本"}〉`, "banner");
      }

      function use(power: Power, target?: Ball) {
        if (!game.usePower(power, target)) return;
        energy = 0;
        selected = null;
        hover = undefined;
        stats.powers++;
        if (power === "upgrade" && target) {
          highest = Math.max(highest, target.level + 1);
          discover(target.level + 1);
        }
        if (target) controls.juice.burst(target.body.position.x, target.body.position.y, assets[target.level].color, 20, 140);
        else controls.juice.shake(6, 200);
        controls.sound({ pitch: 300, slideTo: 620, wave: "triangle" });
        syncHud();
      }

      function act(action: "hold" | "clear" | Power) {
        if (!active) return;
        if (action === "clear") {
          const count = game.clearHalf();
          if (!count) return;
          stats.cleared += count;
          controls.sound({ pitch: 500, slideTo: 240 });
          syncHud();
          return;
        }
        if (action === "hold") {
          if (game.hold()) syncHud();
          return;
        }
        if (energy < MERGE.energyMax || (mode === "daily" && action !== "shake")) return;
        if (action === "shake") use(action);
        else {
          selected = selected === action ? null : action;
          hover = undefined;
          game.clearBuffer();
          syncHud();
        }
      }

      function targetAt(x: number, y?: number) {
        if (!selected) return;
        let closest: Ball | undefined;
        let distance = Infinity;
        for (const ball of game.targets(selected)) {
          const position = ball.body.position;
          const gap = y === undefined ? Math.abs(position.x - x) : Math.hypot(position.x - x, position.y - y);
          if ((y === undefined || gap <= game.radii[ball.level]) && gap < distance) {
            closest = ball;
            distance = gap;
          }
        }
        return closest;
      }

      function swipeCancelled(event: GamePointer) {
        return pointer?.touch && event.y < 0 && pointer.startY - event.y >= MERGE.swipeCancel;
      }

      return {
        step(seconds) {
          active = true;
          const direction = Number(keys.has("ArrowRight")) - Number(keys.has("ArrowLeft"));
          if (direction) {
            game.nudge(direction * keySpeed * seconds);
            keySpeed = Math.min(MERGE.keyMaxSpeed, keySpeed + MERGE.keyAcceleration * seconds);
          } else keySpeed = MERGE.keySpeed;
          const oldDrops = game.drops;
          const oldMultiplier = multiplier();
          const oldLeftHand = leftHand;
          leftHand = controls.settings.leftHand;
          game.setAssist(controls.settings.assist);
          const merges = game.step(seconds);
          if (oldDrops !== game.drops) noteDrop();
          const { juice } = controls;
          for (const merge of merges) {
            const bonus = chain.push(merge.time);
            const points = Math.round(merge.points * bonus);
            score = mode === "zen" ? score + points : Math.min(scoreRule.maxScore, score + points);
            energy = Math.min(MERGE.energyMax, energy + (merge.level + 1) * MERGE.energyPerLevel);
            stats.merges++;
            if (merge.largest) stats.largest++;
            highest = Math.max(highest, merge.level);
            discover(merge.level);
            const tier = merge.largest ? 3 : merge.level + 1 >= FEEDBACK.bigLevel ? 2 : 0;
            juice.burst(merge.x, merge.y, assets[merge.level].color, 8 + tier * 6, 100 + tier * 45);
            juice.floatText(merge.x, merge.y, bonus > 1 ? `+${points} · ×${bonus}` : `+${points}`);
            controls.sound({ pitch: controls.note() * (1 + tier * 0.17), wave: tier ? "triangle" : "sine" });
            if (tier >= 1) juice.shake(tier * 2, 100 + tier * 30);
            if (chain.size > 1) juice.floatText(merge.x, merge.y - 30, `连锁 ×${chain.size}`, "banner");
            if (tier === 2) {
              juice.vibrate(FEEDBACK.bigVibration);
              if (names[merge.level]) juice.floatText(merge.x, merge.y - 58, names[merge.level]);
            }
            if (merge.largest) {
              juice.flash(FEEDBACK.topFlashMs);
              juice.slowMo(FEEDBACK.topSlowScale, FEEDBACK.topSlowMs);
              juice.hitStop(FEEDBACK.topPauseMs);
              juice.vibrate([...FEEDBACK.topVibration]);
              juice.floatText(WIDTH / 2, HEIGHT / 2, "大波波！", "banner");
            }
          }
          chain.expire(game.time, game.settled);
          if (merges.length) controls.setScore(score);
          if (warning !== game.danger || merges.length || oldDrops !== game.drops || oldMultiplier !== multiplier() || leftHand !== oldLeftHand) {
            warning = game.danger;
            syncHud();
          }
          const nextUrgent = game.dangerRemaining !== null && game.dangerRemaining <= MERGE.urgentWarning;
          if (nextUrgent && !urgent) {
            controls.sound({ pitch: 180, slideTo: 135, wave: "triangle", decay: MERGE.urgentWarning, gain: 0.7 });
            juice.vibrate(FEEDBACK.warningVibration);
          }
          urgent = nextUrgent;
          if (game.failed) { active = false; controls.finish(); }
        },
        pointer(event) {
          if (event.type === "down" && pointer === null) {
            pointer = { id: event.id, startY: event.y, y: event.y, touch: event.pointerType !== "mouse" };
          }
          if (pointer?.id !== event.id) {
            if (!pointer && event.pointerType === "mouse" && event.type === "move") {
              game.aimAt(event.x);
              hover = targetAt(event.x, event.y);
            }
            return;
          }
          if (event.type === "cancel" || swipeCancelled(event)) { pointer = null; return; }
          game.aimAt(event.x);
          hover = targetAt(event.x, event.y);
          pointer.y = event.y;
          if (event.type === "up") {
            pointer = null;
            if (selected && hover) use(selected, hover);
            else if (selected) { selected = null; syncHud(); }
            else if (event.x >= 0 && event.x <= WIDTH && event.y >= 0 && event.y <= HEIGHT) drop();
          }
        },
        key(key, down) {
          if (key === "ArrowLeft" || key === "ArrowRight") {
            if (!down) keys.delete(key);
            else if (!keys.has(key)) {
              keys.add(key);
              keySpeed = MERGE.keySpeed;
              game.nudge(key === "ArrowLeft" ? -MERGE.keyTap : MERGE.keyTap);
            }
            return true;
          }
          if (key === " " || key === "Enter" || key === "ArrowDown") {
            if (!down) keys.delete(key);
            else if (!keys.has(key)) {
              keys.add(key);
              if (selected) use(selected, targetAt(game.guide().x));
              else drop();
            }
            return true;
          }
          const upper = key.toUpperCase();
          const action = upper === "C" ? "hold" : upper === "X" ? "clear" : POWERS.find(([, , shortcut]) => shortcut === upper)?.[0];
          if (action) {
            if (!down) keys.delete(upper);
            else if (!keys.has(upper)) { keys.add(upper); act(action); }
            return true;
          }
          return false;
        },
        paused() { active = false; pointer = null; keys.clear(); keySpeed = MERGE.keySpeed; game.clearBuffer(); },
        draw(ctx, alpha) {
          drawCabinet(ctx, mode === "zen");
          if (mode !== "zen") {
            ctx.save();
            ctx.strokeStyle = warning ? VERMILION : "#716b65";
            ctx.globalAlpha = warning && !controls.reducedMotion ? 0.65 + 0.35 * Math.cos(game.time * Math.PI * 4) : 1;
            ctx.setLineDash([6, 6]);
            ctx.beginPath();
            ctx.moveTo(0, WARNING_Y);
            ctx.lineTo(WIDTH, WARNING_Y);
            ctx.stroke();
            ctx.restore();
          }

          if (!selected) {
            const { x, y, contactY } = game.guide();
            const radius = game.radii[game.current];
            const previewY = pointer?.touch ? Math.min(contactY, pointer.y - MERGE.touchLift) : y;
            ctx.save();
            ctx.strokeStyle = assets[game.current].color;
            ctx.globalAlpha = game.ready ? .8 : .4;
            ctx.setLineDash([4, 5]);
            ctx.beginPath();
            ctx.moveTo(x, Math.min(previewY + radius, contactY));
            ctx.lineTo(x, contactY);
            ctx.stroke();
            outline(ctx, x, contactY, radius);
            ctx.setLineDash([]);
            ctx.globalAlpha = game.ready ? .85 : .42;
            drawBall(ctx, assets[game.current], x, Math.max(10 - radius, previewY), radius);
            if (controls.settings.assist) {
              ctx.globalAlpha = 0.38;
              drawBall(ctx, assets[game.current], x, contactY, radius);
              ctx.strokeStyle = BONE;
              ctx.globalAlpha = 1;
              outline(ctx, x, contactY, radius + 2);
            }
            ctx.restore();
          }

          if (!controls.reducedMotion) for (const entry of game.attractions) {
            const progress = Math.min(1, (game.time - entry.start) / MERGE.attract);
            const source = entry.largest ? entry.level : entry.level - 1;
            for (const pose of entry.sources) drawBall(ctx, assets[source], blend(pose.x, entry.x, progress),
              blend(pose.y, entry.y, progress), game.radii[source] * (1 - progress * 0.6), pose.angle);
          }
          const targets = selected ? game.targets(selected) : [];
          const highlight = selected ? hover && targets.includes(hover) ? hover : targetAt(game.guide().x) : undefined;
          for (const ball of game.balls.values()) {
            const { body, previous, level, droppedAt, bornAt, dangerSince } = ball;
            const age = Math.min(1, Math.max(0, (game.time - bornAt) / MERGE.growth));
            const pop = controls.reducedMotion || droppedAt !== null ? 1 :
              age < FEEDBACK.growthPeakPhase ? blend(FEEDBACK.growthStart, FEEDBACK.growthPeak, 1 - (1 - age / FEEDBACK.growthPeakPhase) ** 2) :
                blend(FEEDBACK.growthPeak, 1, (age - FEEDBACK.growthPeakPhase) / (1 - FEEDBACK.growthPeakPhase));
            const x = blend(previous.x, body.position.x, alpha);
            const y = blend(previous.y, body.position.y, alpha);
            ctx.save();
            if (selected && !targets.includes(ball)) ctx.globalAlpha = 0.35;
            drawBall(ctx, assets[level], x, y, game.radii[level] * pop, blend(previous.angle, body.angle, alpha));
            ctx.restore();
            const dangerLimit = controls.settings.assist ? MERGE.assistDangerLimit : MERGE.dangerLimit;
            if (dangerSince !== null) {
              ctx.strokeStyle = VERMILION;
              ctx.lineWidth = 3;
              const markerY = Math.max(13, y - game.radii[level] - 14);
              ctx.beginPath();
              ctx.arc(x, markerY, 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, (game.time - dangerSince) / dangerLimit));
              ctx.stroke();
            }
            if (targets.includes(ball)) {
              ctx.strokeStyle = ball === highlight ? "#ffd38b" : "#8ecdc4";
              ctx.lineWidth = ball === highlight ? 4 : 2;
              outline(ctx, x, y, game.radii[level] + 3);
            }
          }
          if (game.time > 0) {
            ctx.fillStyle = HAIR;
            ctx.fillRect(8, HEIGHT - 8, WIDTH - 16, 3);
            ctx.fillStyle = VERMILION;
            ctx.fillRect(8, HEIGHT - 8, (WIDTH - 16) * energy / MERGE.energyMax, 3);
          }
        },
        dispose() { game.dispose(); },
      };
    },
  };
}
