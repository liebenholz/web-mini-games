# 부하 테스트 실행 절차 (Phase 1·2 M6)

운영 VM(Oracle A1, 현재 1 OCPU / 4GB, 서버 컨테이너 2GB. 아래 수용량 보고서는 2 OCPU / 12GB 기준)이 동시에 몇 개의 방을 받을 수 있는지 잰다.
같은 사양의 다른 서버가 없으므로 **운영 VM에서, 사람이 없는 시간에** 한다 (2026-11-25 결정).

## 1. 무엇을 하는가

- Mac에서 부하 생성기(`packages/server/loadtest/`)가 진짜 WebSocket 접속으로 방을 만들고 끝까지 플레이한다.
  - 방장이 방을 만들고 나머지가 방 코드로 들어와 준비한다. 빈자리는 서버 봇이 채운다.
  - 가짜 사람은 0.8~2.5초 생각한 뒤 자기 차례에 서버 봇과 같은 룰 함수로 둔다.
  - 판이 끝나면 모두 나가고 그 자리에서 새 방을 만든다. 방 만들기, 판 저장, 방 정리까지 매번 거친다.
- 단계마다 동시 방 수를 올린다 (기본 5분씩). 서버 `/metrics`를 10초마다 읽어 함께 기록한다.

| 게임                                | 사람 | 서버 봇 | 기본 비율 |
| ----------------------------------- | ---- | ------- | --------- |
| 오목                                | 2    | 0       | 4         |
| 거짓말쟁이 주사위 (4인, 주사위 5개) | 3    | 1       | 2         |
| 원카드 (4인)                        | 3    | 1       | 2         |
| 숫자야구 (3자리)                    | 2    | 0       | 2         |

2026-11-29에 v0.6 게임 8개를 추가했다. 기본 비율에는 넣지 않았고 `--mix`로 고른다 (`--mix reversi:1,updown_bomb:1,…`).

| 게임 (`--mix` 이름)             | 사람 | 서버 봇 | 비고                                                             |
| ------------------------------- | ---- | ------- | ---------------------------------------------------------------- |
| 리버시 (`reversi`)              | 2    | 0       | 한 판이 길다 (60수)                                              |
| 업다운 숫자폭탄 (`updown_bomb`) | 3    | 1       | 4인 방                                                           |
| 풍선 터뜨리기 (`balloon`)       | 3    | 1       | 4인 방                                                           |
| 보물 찾기 (`treasure`)          | 3    | 1       | 모두 동시에 고른다                                               |
| 요트 주사위 (`yacht`)           | 2    | 1       | 3인 방, 한 판 36차례                                             |
| 도둑잡기 (`thief`)              | 3    | 1       | 처음 짝 내기 20초 단계를 거친다                                  |
| 다우트 (`doubt`)                | 3    | 1       | 4인 방. 한 판이 길 수 있다                                       |
| 빙고 (`bingo`)                  | 3    | 1       | 배치 단계를 거친다                                               |
| 장애물 달리기 (`runner`)        | 3    | 1       | 제한 60초. 입력 기록을 서버가 다시 돌린다                        |
| 탑 쌓기 (`tower`)               | 3    | 1       | 제한 60초. 입력 기록을 서버가 다시 돌린다                        |
| 세 번 굴리기 (`three_rolls`)    | 3    | 1       | 단판, 라운드 20초. `--big`은 8명 서바이벌                        |
| 홀로 작은 수 (`lowest_unique`)  | 3    | 2       | 5인 방 3라운드 10초. `--big`은 12인 5라운드                      |
| 높낮이 맞히기 (`highlow`)       | 3    | 1       | 제한 30초. `--big`은 8인 3라운드. 입력 기록을 서버가 다시 돌린다 |
| 사선 결투 (`duel`)              | 3    | 1       | 4인 라운드 20초 상한 8. `--big`은 8인 11×11 판                   |

- 가짜 사람은 서버 봇과 같은 룰 함수로 두고, 공유 상태와 본인에게 온 비밀 정보(패, 판)만 본다 (`packages/server/loadtest/agents.ts`)
- 느린 게임(리버시, 요트, 도둑잡기, 다우트)은 한 판이 몇 분 걸린다. 단계 시간(`--minutes`)을 5분 이상으로 잡고, 동시 방 수가 같아도 판당 메시지 수가 다르다는 점을 해석할 때 감안한다

### 바로 멈추는 조건

- 서버 이벤트 루프 p99가 200ms(`--abort-p99`)를 두 번 연속 넘는다
- 방 만들기·입장 실패가 20번(`--max-join-failures`) 쌓인다
- 언제든 Ctrl+C

멈추면 가짜 사람이 모두 나간다. 진행 중이던 판은 사람이 모두 나간 판이 되어 기록 없이 끝난다 (E-10).

## 2. 준비 🙋

1. **시간:** 접속자가 없는 시간(예: 평일 새벽). `/healthz`의 `inProgress`가 0인지 본다.
2. **백업:** Actions → backup-db → Run workflow로 직전 백업을 하나 만든다. 테스트 기록을 지울 때 필요하면 되돌릴 수 있게 한다.
3. **지표 열기:** VM의 `~/wmg/infra/.env`에 넣는다.
   ```dotenv
   METRICS_TOKEN=<openssl rand -hex 24 로 만든 값>
   METRICS_INTERVAL_SECONDS=10
   # 부하 테스트는 Mac 한 곳에서 방을 수백 개 만든다. IP별 방 만들기 제한(기본 분당 60)을 테스트 동안만 끈다
   MATCHMAKE_PER_MINUTE=0
   ```
   ```bash
   cd ~/wmg/infra && SERVER_IMAGE=ghcr.io/<owner>/web-mini-games/server:<지금 배포된 태그> docker compose up -d server
   ```
   `SERVER_IMAGE`는 `.env`에 없고 배포할 때 CI가 붙여 넘긴다. 빼먹으면 로컬 빌드용 이름(`wmg-server:local`)을 받으려다 실패한다. 이 경우 서버는 바뀌지 않으니 이름을 붙여 다시 실행하면 된다. 지금 태그는 `docker compose ps server`의 IMAGE 열에서 본다.
4. **서버가 올바른 버전으로 떴는지 확인 (필수):** 다시 띄운 직후 `docker compose ps server`의 IMAGE 열이 방금 배포된 태그인지 보고, 부하를 시작하기 전에 가장 새 게임 방이 만들어지는지 짧게 확인한다.
   ```bash
   pnpm --filter server loadtest -- --url wss://api.<도메인> --stages 1 --minutes 0.3 --mix tower:1 --out /tmp/check.json
   ```
   입장 실패가 0이면 통과다. `provided room name "…" not defined`가 나오면 옛 이미지가 떠 있는 것이니 태그를 고쳐 다시 띄운다 (2026-11-30에 옛 태그로 올라가 측정이 무효가 됐다).
5. **VM에서 따로 보기 (선택):** 다른 터미널에서 `docker stats`를 띄워 컨테이너 메모리와 Postgres CPU를 본다.

## 3. 실행 (Mac)

저장소 루트에서:

```bash
export METRICS_TOKEN=<.env와 같은 값>
pnpm --filter server loadtest -- --url wss://api.<도메인> --stages 10,25,50,100,200 --minutes 5
```

| 옵션          | 기본값                                              | 뜻                                                                                                                                                                                                                                                                      |
| ------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--stages`    | `5,10,25,50`                                        | 단계별 동시 방 수                                                                                                                                                                                                                                                       |
| `--minutes`   | `5`                                                 | 단계마다 유지하는 시간                                                                                                                                                                                                                                                  |
| `--mix`       | `gomoku:4,liars_dice:2,one_card:2,bulls_and_cows:2` | 게임 비율. 한 게임만 재려면 `--mix gomoku:1`. 18개 전부 섞으려면 `--mix gomoku:2,liars_dice:1,one_card:1,bulls_and_cows:1,reversi:1,updown_bomb:2,balloon:2,treasure:2,yacht:1,thief:1,doubt:1,bingo:1,runner:1,tower:1,three_rolls:1,lowest_unique:1,highlow:1,duel:1` |
| `--big`       | 끔                                                  | 파티(12명)와 챌린지(8명) 게임을 **최대 크기 방**으로 돌린다 (사람은 정원의 절반, 나머지는 서버 봇). 나머지 게임은 기본 크기 그대로다. 인원이 늘면 판당 메시지가 늘어서 같은 방 수라도 부하가 다르다                                                                     |
| `--think`     | `800-2500`                                          | 사람이 생각하는 시간(ms)                                                                                                                                                                                                                                                |
| `--abort-p99` | `200`                                               | 멈추는 이벤트 루프 p99(ms)                                                                                                                                                                                                                                              |
| `--out`       | `loadtest-<시각>.json`                              | 결과 파일 (커밋하지 않는다)                                                                                                                                                                                                                                             |

- 단계가 끝날 때마다 결과 파일을 다시 쓴다. 중간에 멈춰도 끝난 단계는 남는다.
- 결과 파일에 토큰은 `***`로만 남는다.
- Mac의 CPU도 본다. Mac이 먼저 바빠지면 숫자가 서버 한계가 아니다.

**2026-11-30 전체 재측정 계획** (게임이 14개가 되고 인원 상한이 바뀌었다):

1. **혼합 (기본 크기)**: 14개 전부 섞어서 `--stages 10,25,50,100,200 --minutes 5` (지난 보고서 `docs/reports/load-test-20261129.md`와 비교한다, 약 30분).
2. **최대 크기 방**: 같은 혼합에 `--big`를 붙여 `--stages 10,25,50,100 --minutes 5` (약 25분). 인원이 늘어서 메시지가 많은 쪽의 한계를 본다.
3. 한계 근처가 보이면 그 단계 위(예: 300, 400방)와 게임별 단독(`--mix <게임>:1`)을 이어서 돈다.
4. 확인할 것: 입장 지연 p99 (지난번 200방에서 약 3초로 올랐고 원인이 안 나왔다), 클라이언트 경합 오류(`INVALID_STATE`, `NOT_YOUR_TURN`, `STALE_TURN`), 챌린지 게임의 입력 기록 재계산 비용, 점수 불일치(서버 로그의 `mismatches`).

권장 순서: 혼합으로 한계 근처를 찾은 뒤, 게임별로 한 번씩(`--mix <게임>:1`) 같은 단계를 돈다 (M6 완료 기준: 게임별·혼합 최대 동시 방 수).

## 4. 끝난 뒤 🙋

1. **테스트 판 지우기:** 부하용 게스트 ID는 모두 `loadtest-`로 시작한다. VM의 `~/wmg/infra`에서 먼저 개수를 보고 지운다.
   ```bash
   docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
   ```
   ```sql
   -- 지울 판과 게스트 수
   SELECT count(DISTINCT game_id) FROM game_players WHERE player_id LIKE 'loadtest-%';
   SELECT count(*) FROM players WHERE id LIKE 'loadtest-%';

   BEGIN;
   -- rounds, bids, game_players는 ON DELETE CASCADE로 같이 지워진다
   DELETE FROM games WHERE id IN (SELECT game_id FROM game_players WHERE player_id LIKE 'loadtest-%');
   DELETE FROM players WHERE id LIKE 'loadtest-%';
   COMMIT;
   ```
   부하용 접속은 `/visit`를 보내지 않으므로 방문자 수에는 들어가지 않는다.
2. **지표 간격과 방 만들기 제한 되돌리기:** `.env`에서 `METRICS_INTERVAL_SECONDS`, `MATCHMAKE_PER_MINUTE` 줄을 지우고 2장 3번과 같은 명령(`SERVER_IMAGE=… docker compose up -d server`)으로 다시 띄운다.
3. **확인:** `/healthz`, `/stats`(1분 캐시)가 테스트 전 숫자로 돌아왔는지 본다.
4. **보고서:** 결과 파일로 `docs/reports/load-test-YYYYMMDD.md`를 쓴다. 단계별 방 수, 접속 수, 메모리, CPU, 이벤트 루프 p99, 초당 메시지, 입장 지연, 오류, 멈춘 이유, 병목과 개선 항목.

## 5. 로컬에서 미리 해 보기

DB 없이 서버를 띄우고 작은 단계로 돌린다.

```bash
PORT=2580 METRICS_TOKEN=local-loadtest-token-0123456789 METRICS_INTERVAL_SECONDS=10 pnpm --filter server dev
```

```bash
METRICS_TOKEN=local-loadtest-token-0123456789 pnpm --filter server loadtest -- --url ws://localhost:2580 --stages 2,4 --minutes 1
```
