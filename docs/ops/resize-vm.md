# 운영 VM 사양 줄이기: 2 OCPU / 12GB → 1 OCPU / 4GB

같은 계정의 다른 프로젝트에 자원을 나눠 주려고 A1 VM을 1 OCPU / 4GB로 줄이는 절차다. 🙋 표시는 사람이 OCI 콘솔이나 VM에서 직접 하는 작업이다.

## 0. 먼저 알아 둘 것

- **되돌리기:** 줄이는 것은 언제든 되지만, 다시 늘릴 때는 그 순간 같은 호스트에 여유가 있어야 한다. 다른 프로젝트가 그 자원을 쓰고 있으면 거절될 수 있다. 되돌릴 일이 생길 수 있다면 자원을 나눠 주기 전에 한 번 더 생각한다.
- **무료 한도:** 계정 전체 A1 합계 4 OCPU / 24GB 안이다. 줄이면 비용은 그대로 0이다.
- **재부팅이 한 번 필요하다.** 이 동안 서버가 멈춘다 (보통 몇 분). 플레이어가 적은 시간에 한다.
- **측정 근거** (`docs/reports/load-test-20261130.md`): 게임 서버는 Node 프로세스 하나라 2 OCPU에서도 코어 1개만 썼다. 동시 200방에서 서버 CPU 평균 13%, 메모리 약 230MB였고, 지금 실제 사용량은 한 자릿수 방이다. **1 OCPU / 4GB 환경에서 직접 측정한 값은 없다.** Postgres, Redis, Caddy와 배포 때의 이미지 받기가 같은 코어를 나눠 쓴다.

## 1. 메모리 배분

| 구성                  | 한도 / 예상                                               |
| --------------------- | --------------------------------------------------------- |
| 서버 컨테이너         | 한도 **2GB** (지금 8GB). 200방 기준 약 230MB, 방당 약 1MB |
| Redis                 | `maxmemory` 256MB (이미 설정됨)                           |
| Postgres, Caddy       | 각각 수십 MB                                              |
| OS, Docker, Tailscale | 약 0.5~1GB                                                |

합치면 4GB 안에서 여유가 있다. 서버 한도를 VM 메모리보다 작게 두어야 메모리가 모자랄 때 호스트가 임의의 프로세스를 죽이는 대신 서버 컨테이너만 제한된다.

## 2. 순서

1. 설정 파일 먼저 (PR + 태그 배포)
2. 백업
3. 서버 멈추기 (진행 중인 판 비우기)
4. OCI에서 사양 줄이기 🙋
5. 확인

### 2-1. 서버 메모리 한도 낮추기 (코드 변경, VM은 아직 그대로)

`infra/docker-compose.yml`의 서버 `deploy.resources.limits.memory`를 `8g`에서 `2g`로, 위 주석을 1 OCPU / 4GB 기준으로 고치는 PR을 낸다. 같은 PR에서 `CLAUDE.md`, `README.md`, `docs/ops/deploy-oracle.md`, `docs/ops/load-test.md`의 사양 설명도 새 사양으로 맞춘다.

머지한 뒤 새 태그(`vX.Y.Z`)를 올려 배포한다 (`docs/ops/deploy-oracle.md` 12장, GitHub Actions 승인 필요). 12GB VM에서 한도만 먼저 낮추는 것이라 안전하다. 배포 뒤 `docker stats --no-stream`으로 서버 메모리 한도가 2GiB로 보이는지 확인한다.

### 2-2. 백업 🙋

사양을 바꾸기 전에 DB 덤프를 하나 받아 둔다. 매일 도는 `backup-db` 워크플로 결과가 있으면 가장 최근 것이 성공했는지만 확인해도 된다 (`deploy-oracle.md` 16장). 바로 직전 판까지 필요하면 Actions에서 `backup-db`를 수동 실행한다.

### 2-3. 서버를 정리해서 멈추기 🙋

OCI 콘솔에서 인스턴스를 재부팅하면 Docker가 종료 신호를 받고 곧바로 내려갈 수 있어, 진행 중인 판이 중간에 끊긴다. 서버 컨테이너가 판이 끝나기를 기다려 주도록 **먼저 직접** 멈춘다. tailnet으로 VM에 접속해서:

```bash
cd ~/wmg/infra
docker compose stop server   # 새 방을 막고, 진행 중인 판이 끝날 때까지 최대 약 15분 기다린다
docker compose ps            # server가 Exited인지 확인
```

멈춘 동안 클라이언트에서는 새 방을 만들 수 없다. 15분이 넘게 안 끝나면 남은 판은 종료된다 (`SHUTDOWN_DRAIN_SECONDS`).

### 2-4. OCI 콘솔에서 사양 줄이기 🙋

1. OCI 콘솔 → Compute → Instances → 해당 인스턴스.
2. **Edit** → **Edit shape** (또는 More actions → Edit shape).
3. Shape는 `VM.Standard.A1.Flex` 그대로, **OCPU 1**, **Memory 4 GB**로 바꾼다.
4. 저장한다. 콘솔이 재부팅을 안내하면 승인한다. 인스턴스가 Stopping → Starting → Running으로 돌아올 때까지 기다린다.

이렇게 두면 안 되는 것:

- 인스턴스를 **Terminate**하지 않는다 (디스크가 지워진다). Edit shape만 쓴다.
- 부트 볼륨 크기는 바꾸지 않는다. 사양 변경과 관계없다.
- 임시 공용 IP를 쓰고 있어도 재부팅에서는 보통 유지되지만, 바뀌면 DNS(`api.`)와 Tailscale 연결을 확인한다. 고정이 필요하면 Reserved public IP를 따로 잡는다.

### 2-5. 확인 🙋

재부팅이 끝나면 tailnet으로 VM에 접속한다.

```bash
nproc                         # 1
free -h                       # 약 4GB (실제 사용 가능은 3.5GB 안팎)
cd ~/wmg/infra
docker compose ps             # postgres, redis, caddy, server 모두 Up (restart: unless-stopped라 자동으로 올라온다)
docker stats --no-stream      # 서버 메모리 한도 2GiB
curl -s https://api.<도메인>/healthz
```

`server`가 올라오지 않았다면 `SERVER_IMAGE`가 `.env`에 없어서 생긴 문제일 수 있으니, 지금 태그를 지정해 다시 띄운다.

```bash
SERVER_IMAGE=ghcr.io/<owner>/web-mini-games/server:<지금 태그> docker compose up -d server
```

그다음 폰과 PC에서 방을 만들고 봇과 한 판을 끝까지 해 본다 (`deploy-oracle.md` 13장).

## 3. 줄인 뒤 지켜볼 것

- **CPU:** `docker stats`에서 서버 컨테이너뿐 아니라 VM 전체(`top`) 사용률이 평소 50%를 넘는지 본다. 한 코어를 서버와 Postgres가 함께 쓴다.
- **메모리:** `free -h`의 available이 1GB 아래로 내려가면 서버 한도나 Redis `maxmemory`를 다시 본다. 스왑이 필요하면 2GB 정도를 만들 수 있지만, 디스크 I/O가 느려질 수 있어 마지막 수단이다.
- **배포 시:** 이미지를 받고 컨테이너를 교체하는 순간 CPU가 잠깐 오른다. 판이 몰리는 시간대는 피한다.
- **지표:** `deploy-oracle.md` 15장의 `/metrics`와 외부 헬스 체크가 계속 정상인지 본다.
- **방이 수백 개로 늘 것 같을 때:** 1 OCPU에서 직접 부하 테스트를 한 번 한다 (`docs/ops/load-test.md`). 지금까지의 수용량 수치는 2 OCPU 기준이다.

## 4. 되돌리기

OCI 콘솔에서 같은 방식으로 Edit shape를 열어 값을 올린다. 호스트에 자리가 없으면 거절된다. 서버 한도(`2g`)는 코드에 있으므로 올린 뒤 필요하면 PR로 다시 키운다.
