"use client";

import { useState } from "react";
import { TEST_PICKER } from "@/lib/play/catalog";
import type { Leaderboard } from "@/lib/play/scores";
import { BoboPicker, type ChosenSet } from "./BoboPicker";
import { GameShell } from "./GameShell";
import { PlayResult } from "./PlayResult";
import { ScoreBoard } from "./PlayUI";
import { testProgram } from "./test-program";

type Props = {
  shareCode: string | null;
  tags: { slug: string; name: string }[];
  initialBoard: Leaderboard;
  named: boolean;
};

export default function TestPlayground({ shareCode, tags, initialBoard, named }: Props) {
  const [chosen, setChosen] = useState<ChosenSet | null>(null);
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const currentBoard = board ?? initialBoard;
  return (
    <>
      <div hidden={chosen !== null}>
        <BoboPicker game="merge" config={TEST_PICKER} storageScope="g1-test" tags={tags} shareCode={shareCode} onChoose={setChosen} />
      </div>
      {chosen && <GameShell chosen={chosen} program={testProgram} best={currentBoard.mine?.score ?? null}
        finishLabel="结束本局" onRepick={() => setChosen(null)}
        renderResult={(round, replay) => (
          <PlayResult mode="g1-test" chosen={chosen} round={round} named={named} replay={replay} repick={() => setChosen(null)} onScored={setBoard} />
        )} />}
      <ScoreBoard title="测试排行榜" board={currentBoard} />
    </>
  );
}
