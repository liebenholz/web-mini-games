# 효과음

- 소리는 파일 없이 WebAudio로 만든다 (`packages/client/src/sfx.ts`). 용량과 라이선스 문제가 없다. 시안: `docs/mockups/sfx.html`
- 설정 시트의 "효과음" 스위치로 켜고 끈다. 기본은 켬, 저장 키는 `wmg.sound`. 화면이 가려져 있으면 소리를 내지 않는다.
- 브라우저는 사용자 입력 뒤에야 소리를 허용하므로, 첫 터치·키 입력에서 오디오를 깨운다.

## 어디서 소리가 나나

| 상황 | 소리 | 코드 |
| --- | --- | --- |
| 버튼·게임 카드 누름 | tap | `main.ts` |
| 시트 열림·닫힘, 복사됨, 스위치 | sheetOpen·sheetClose, copied, switchOn·switchOff | `rulesSheet.ts`, `waitingParts.ts`, `settingsSheet.ts` |
| 대기실 입장·퇴장·준비, 카운트다운, 시작, 내 차례, 판 끝(승·패·무), 수 놓음, 연결 끊김·복귀, 거절 | 방 상태 변화에서 고른다 | `sfxWatch.ts` `cuesForChange`, `roomSession.ts` |
| 내 차례 마감 5초 전부터 | tick (1초마다) | `sfxWatch.ts` `tickDelays` |
| 게임 안의 사건 (선언, 라이어, 카드 냄·뽑음, 풍선 등) | 서버 메시지 이름으로 고른다 | `sfxWatch.ts` `cueForMessage` |

새 게임이 같은 이름의 값(phase, currentTurn, players …)과 메시지를 쓰면 코드 없이 소리가 붙는다. 게임만의 소리는 `MESSAGE_CUES`에 메시지 이름을 더한다.
