import type { GameDefinition } from "../../packages/game-core";

export const sudoku: GameDefinition = {
  id: "sudoku", title: "数独", description: "用数字或角色填满棋盘，每行、每列、每宫都不重复。",
  subject: "数学", recommendedAge: "儿童与成人", learningGoal: "观察行、列和宫，用排除法推理",
  status: "可用", playLabel: "玩数独", route: "?play=sudoku",
  mount(context) {
    let disposed = false;
    let clean: (() => void) | undefined;
    void import("./workbench").then(({ mountSudoku }) => {
      if (!disposed) clean = mountSudoku(context.container).destroy;
    });
    return { destroy() { disposed = true; clean?.(); } };
  },
};
