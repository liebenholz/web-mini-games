# 부하 테스트 보고서 (2026-12-27, 1 OCPU / 4GB 근사, 로컬 Docker)

VM을 1 OCPU / 4GB로 줄인 뒤(2026-12-22) 처음 하는 용량 확인이다. 운영 서버에는 부하를 걸지 않고 Mac의 Docker에서 같은 구성을 흉내 냈다. **운영 VM에서 잰 값이 아니라 근사치**다.

## 조건

- 대상: `main`(`bf25e64`)의 서버 이미지를 `packages/server/Dockerfile`로 직접 빌드 (서버 `NODE_ENV=production`, 시간 배율 없음)
- 구성: 서버, Postgres 17, Redis 7을 **CPU 코어 1개에 같이 묶고**(`cpuset: "0"`), 서버 컨테이너 메모리 한도 2GB. 운영 `infra/docker-compose.yml`의 한도와 같다. Caddy(TLS)는 뺐다
- 호스트: Apple Silicon Mac, Docker VM 5코어 / 8GB. 부하 생성기도 같은 Mac에서 `ws://localhost`로 접속했다
- 도구: `pnpm --filter server loadtest` (절차는 `docs/ops/load-test.md`). `MATCHMAKE_PER_MINUTE=0`, 지표 10초 간격
- 게임 비율: 18개 전부 (오목 2 : 업다운 2 : 풍선 2 : 보물 찾기 2 : 나머지 1씩), 기본 크기 방
- 단계: 10 → 25 → 50 → 100 → 200 방, 단계마다 5분 (표본 30개)

## 결과

| 동시 방 | 접속 | 서버 CPU 평균 / 최대¹ | 이벤트 루프 사용률 평균 / 최대 | 이벤트 루프 p99 최고 | 루프 최대 지연 | 메모리(rss) 최대 | 초당 메시지 | 입장 p50 / p99 |
| ------- | ---- | --------------------- | ------------------------------ | -------------------- | -------------- | ---------------- | ----------- | -------------- |
| 10      | 27   | 5.1 / 7.2%            | 4.4 / 6.5%                     | 22ms                 | 91ms           | 96MB             | 6           | 15 / 41ms      |
| 25      | 66   | 8.4 / 11.2%           | 7.8 / 10.5%                    | 14ms                 | 56ms           | 103MB            | 17          | 17 / 48ms      |
| 50      | 131  | 9.9 / 13.0%           | 9.5 / 12.5%                    | 22ms                 | 307ms          | 110MB            | 30          | 11 / 50ms      |
| 100     | 263  | 12.4 / 14.3%          | 12.2 / 14.3%                   | 12ms                 | 134ms          | 166MB            | 62          | 9 / 56ms       |
| 200     | 524  | 16.9 / 19.7%          | 17.0 / 19.9%                   | 12ms                 | 97ms           | 174MB            | 124         | 9 / 42ms       |

¹ 코어 1개를 100%로 본 10초 평균. 서버 프로세스만의 값이다.

- 끝까지 끝난 판 1,183판. 모든 단계에서 입장 실패 0, 접속 끊김 0, 요청 제한 0, DB 재시도·유실 0, 자동 중단 없음.
- 클라이언트 오류는 `NOT_ALL_READY`뿐이다 (단계마다 19~378건). 부하 생성기가 준비 완료 전에 시작을 누르는 경합이고, 서버가 정상적으로 거절한 것이다. 지난 측정에서도 나오던 종류다.
- 서버 컨테이너 메모리 한도(2GB) 대비 rss는 최대 174MB였다.

## 해석

- **1 OCPU로 줄인 뒤에도 200방(접속 약 520)까지 한계 징후가 없다.** CPU 평균은 17%, 최대 20%이고 방 수에 따라 완만하게 늘었다.
- 지난 운영 측정(`load-test-20261130.md` A, 2 OCPU / 12GB, 14개 게임)의 200방은 CPU 평균 13.0 / 최대 16.5%였다. 이번 값(16.9 / 19.7%)이 조금 높다. 서버·Postgres·Redis가 코어 하나를 나눠 쓰고 게임이 18개로 늘었기 때문으로 보인다. 같은 자릿수라서 이 근사는 운영 값을 크게 낮춰 잡은 것 같지는 않다. 다만 Mac과 Ampere A1의 코어 성능이 다르므로 단정하지 않는다.
- 이벤트 루프 p99(12~22ms)는 지난 운영 측정(약 2ms)보다 크다. Docker VM 위에서 DB와 코어를 나눠 쓰고 부하 생성기가 같은 호스트에서 돌았기 때문이라 운영 값으로 읽지 않는다. 입장 지연(9~17ms)이 짧은 것은 localhost 접속이라서이고 운영 값과 비교할 수 없다.
- 순간 멈춤은 50방 단계에서 307ms가 한 번 나왔다. 판 종료가 몰릴 때 기록 저장·방 정리·새 방 만들기가 겹친다는 지난 보고서의 설명과 같은 현상으로 보이고, 200방에서는 97ms로 더 작았다. 원인은 이번에도 따로 나누어 보지 않았다.

## 한계

- 운영 VM의 코어, 네트워크(TLS, Cloudflare), Caddy를 거치지 않았다.
- 부하 생성기와 서버가 같은 호스트라서 서로 CPU를 나눴다.
- 200방보다 위, 최대 크기 방(`--big`), 게임별 단독 측정은 하지 않았다.
- 판단: 지금 예상 사용량(하루 수십 판, 동시 방 한 자릿수)과 바이베 등록으로 늘 수 있는 수십 방 수준에서는 여유가 크다. 동시 방이 수백 개를 넘을 것 같으면 운영 VM에서 `docs/ops/load-test.md` 절차로 다시 잰다.

## 재현

임시 폴더에 더미 `.env`(`POSTGRES_*`, `CORS_ORIGINS`, `METRICS_TOKEN`, `MATCHMAKE_PER_MINUTE=0`, `SERVER_IMAGE`)와 아래 override를 두고 실행했다. 측정 뒤 컨테이너, 볼륨, 이미지는 지웠다.

```yaml
# override.yml
services:
  server:
    build:
      context: <저장소 루트>
      dockerfile: packages/server/Dockerfile
    cpuset: '0'
    ports: ['127.0.0.1:2567:2567']
    networks: [internal, edge]
  postgres:
    cpuset: '0'
  redis:
    cpuset: '0'
```

```bash
cd infra
docker compose -p wmgload --env-file <.env> -f docker-compose.yml -f override.yml up -d --build server postgres redis
METRICS_TOKEN=<.env와 같은 값> pnpm --filter server loadtest -- --url ws://localhost:2567 \
  --stages 10,25,50,100,200 --minutes 5 --mix <18개 비율>
```
