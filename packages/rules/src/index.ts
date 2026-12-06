export * from './types.js';
export * from './bid.js';
export * from './table.js';
export * from './bot.js';
export * from './room.js';
export * from './protocol.js';

/** 오목 룰 엔진 (docs/specs/gomoku.md). 이름이 겹치지 않게 네임스페이스로 내보낸다: gomoku.checkPlace(...) */
export * as gomoku from './games/gomoku/index.js';

/** 원카드 룰 엔진 (docs/specs/one-card.md): oneCard.playCard(...) */
export * as oneCard from './games/one-card/index.js';

/** 숫자야구 룰 엔진 (docs/specs/bulls-and-cows.md): bulls.score(...) */
export * as bulls from './games/bulls-and-cows/index.js';

/** 리버시 룰 엔진 (docs/specs/reversi.md): reversi.placeStone(...) */
export * as reversi from './games/reversi/index.js';

/** 업다운 숫자폭탄 룰 엔진 (docs/specs/updown-bomb.md): updown.callNumber(...) */
export * as updown from './games/updown-bomb/index.js';

/** 풍선 터뜨리기 룰 엔진 (docs/specs/balloon.md): balloon.pump(...) */
export * as balloon from './games/balloon/index.js';

/** 보물 찾기 룰 엔진 (docs/specs/treasure.md): treasure.resolveRound(...) */
export * as treasure from './games/treasure/index.js';

/** 높낮이 맞히기 룰 엔진 (docs/specs/highlow.md): highlow.simulate(...) */
export * as highlow from './games/highlow/index.js';

/** 홀로 작은 수 룰 엔진 (docs/specs/lowest-unique.md): lowestUnique.resolveRound(...) */
export * as lowestUnique from './games/lowest-unique/index.js';

/** 사선 결투 룰 엔진 (docs/specs/duel.md): duel.resolveRound(...) */
export * as duel from './games/duel/index.js';

/** 세 번 굴리기 룰 엔진 (docs/specs/three-rolls.md): threeRolls.applyReroll(...) */
export * as threeRolls from './games/three-rolls/index.js';

/** 요트 주사위 룰 엔진 (docs/specs/yacht.md): yacht.scoreCategory(...) */
export * as yacht from './games/yacht/index.js';
export * from './stats.js';
export * from './clientErrors.js';

/** 도둑잡기 룰 엔진 (docs/specs/thief.md): thief.draw(...) */
export * as thief from './games/thief/index.js';

/** 다우트 룰 엔진 (docs/specs/doubt.md): doubt.play(...) */
export * as doubt from './games/doubt/index.js';

/** 빙고 룰 엔진 (docs/specs/bingo.md): bingo.call(...) */
export * as bingo from './games/bingo/index.js';

/** 장애물 달리기 룰 엔진 (docs/specs/runner.md): runner.simulate(...) */
export * as runner from './games/runner/index.js';

/** 챌린지 공통 (러너, 탑 쌓기 …): challenge.rankScores(...) */
export * as challenge from './games/challenge/index.js';

/** 탑 쌓기 룰 엔진 (docs/specs/tower.md): tower.simulate(...) */
export * as tower from './games/tower/index.js';
