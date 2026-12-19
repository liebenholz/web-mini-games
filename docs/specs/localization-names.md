# 게임 이름·별칭 조사 (현지화 L4)

- 상태: **승인됨, 구현 완료** (2026-12-19, 이 표대로 `strings.csv`의 `catalog.*`에 반영). [통용] 이름과 임시 이름은 초안으로 두고 원어민 검수 때 고친다
- 근거: `docs/specs/localization.md` 6장, LC-06 (다른 회사 게임의 이름·고유 용어는 번역 이름으로 쓰지 않는다)
- 게임은 18개다 (명세 6장의 "17개"는 탑 쌓기 추가 전 숫자라 승인 때 고친다)
- 출처 표기: **[확인]** 이번 조사에서 검색 결과로 직접 본 것, **[통용]** 현지에서 흔한 이름이라 판단했으나 출처를 못 본 것

## 0. 결정 사항 (2026-12-19 사용자 답변)

1. 상표성 이름(Othello, Perudo 등)을 **검색 별칭에만** 두는 기존 방식을 en·ja·zh에도 적용한다. 화면 표시 이름에는 쓰지 않는다
2. 야추·야찌는 **한국어 전용** 별칭이다. 다른 언어에는 그 나라에서 실제로 쓰는 별칭을 따로 둔다 (아래 2장, 확인 결과 반영)
3. 이름이 둘 이상이면 **더 널리 쓰이는 쪽을 정식 이름**, 나머지는 별칭으로 둔다 → 도둑잡기 en은 `Old Maid`
4. 원카드는 **음역만** 하고 설명 문구는 붙이지 않는다

## 1. 이름

`name`은 화면에 보이는 이름, `aliases`는 검색에만 쓴다. 한국어는 지금 그대로다.

| id | 한국어 | en | ja | zh(간체) | 근거·메모 |
| --- | --- | --- | --- | --- | --- |
| liars-dice | 거짓말쟁이 주사위 | Liar's Dice | ライアーズダイス | 吹牛骰子 | en: Liar's Dice가 정식, Perudo·Dudo·Cachito는 별칭 [확인: Steam 설명]. zh: 吹牛·大话骰 [확인] |
| gomoku | 오목 | Gomoku | 五目並べ | 五子棋 | [통용] |
| one-card | 원카드 | One Card | ワンカード | One Card | 음역만 (설명 없음). zh는 현지 이름이 없어 원문 표기를 쓰고 一张牌는 별칭 — **이 항목 확인 필요** |
| bulls-and-cows | 숫자야구 | Bulls and Cows | ヒット＆ブロー | 猜数字 | zh: 猜数字(1A2B)가 일반 이름 [확인: 앱·사이트 다수]. ja ヌメロン은 상표라 제외. ヒット＆ブロー [통용] |
| reversi | 리버시 | Reversi | リバーシ | 黑白棋 | zh 黑白棋가 일반 이름, 翻转棋·反棋·苹果棋·奥赛罗棋는 별칭 [확인: 위키·萌娘百科]. ja는 リバーシ/オセロ 둘 다 쓰임 [확인] |
| updown-bomb | 업다운 숫자폭탄 | Number Bomb | ナンバーボム | 数字炸弹 | 검색에서 근거를 못 찾음 [통용] |
| balloon | 풍선 터뜨리기 | Pop the Balloon | 風船割り | 吹气球 | [통용] |
| treasure | 보물 찾기 | Treasure Hunt | 宝探し | 寻宝 | [통용] |
| yacht | 요트 주사위 | Yacht Dice | ヨットダイス | 快艇骰子 | ja 위키: 「ヤッツィー(Yahtzee)…ヨットとも呼ばれる」, zh 위키 문서명이 快艇骰子 [확인]. Yahtzee·ヤッツィー는 상표라 이름 제외 |
| three-rolls | 세 번 굴리기 | Three Rolls | 三回振り | 三次掷骰 | **임시** |
| lowest-unique | 홀로 작은 수 | Lowest Unique | 最小ユニーク数 | 唯一最小数 | **임시**. 검색에서 근거를 못 찾음 |
| thief | 도둑잡기 | Old Maid | ババ抜き | 抽鬼牌 | ja ババ抜き = Old Maid [확인: 사전·위키]. 변형 ジジ抜き도 확인. zh 抽鬼牌 [통용] |
| doubt | 다우트 | Doubt | ダウト | 质疑牌 | ja ダウト [확인]. en의 Cheat·BS·I Doubt It은 별칭. zh [통용] |
| bingo | 빙고 | Bingo | ビンゴ | 宾果 | [통용] |
| duel | 사선 결투 | Line Duel | 射線決闘 | 射线对决 | **임시** |
| highlow | 높낮이 맞히기 | Higher or Lower | ハイ＆ロー | 猜高低 | **임시** |
| runner | 장애물 달리기 | Obstacle Runner | 障害物ランナー | 障碍跑酷 | [통용] |
| tower | 탑 쌓기 | Tower Stack | タワー積み | 堆塔 | [통용] |

## 2. 검색 별칭 (언어별)

기존 한국어 별칭은 그대로(야추·야찌 포함, 한국어 전용). 아래는 각 언어 화면에서 검색할 때만 쓴다. 굵게 표시한 것은 이번에 확인한 별칭이다.

| id | en | ja | zh |
| --- | --- | --- | --- |
| liars-dice | **perudo, dudo, cachito, pirate dice**, liar | ダイス, ライアー | **吹牛, 大话骰**, 骗子骰 |
| gomoku | five in a row, connect five | 五目, 連珠 | 五目, 连珠 |
| one-card | onecard | ワンカード, 韓国トランプ | 一张牌, 韩国扑克 |
| bulls-and-cows | numbers game | 数当て, ヒットアンドブロー | **1A2B**, 猜数 |
| reversi | **othello**, flip | **オセロ**, 白黒 | **翻转棋, 反棋, 苹果棋, 奥赛罗棋** |
| updown-bomb | updown, bomb | アップダウン, 爆弾 | 炸弹, 大小炸弹 |
| balloon | balloon, pump | 風船 | 气球 |
| treasure | treasure | 宝, 宝さがし | 找宝, 藏宝 |
| yacht | dice, yacht | **ヨット**, ダイス | **快艇**, 骰子 |
| three-rolls | dice, roll | サイコロ, 三回 | 骰子, 三次 |
| lowest-unique | unique, lowest | ユニーク, 最小 | 唯一, 最小 |
| thief | joker thief, joker | **ババ, ジジ抜き**, ジョーカー | 鬼牌, 抓小丑 |
| doubt | cheat, bs, i doubt it, bluff | 嘘, ブラフ | 怀疑, 吹牛, 抓谎 |
| bingo | — | — | — |
| duel | duel, laser | 決闘, レーザー | 决斗, 激光 |
| highlow | high low, higher lower | ハイロー, 大小 | 高低, 猜牌 |
| runner | run, jump | ラン, ジャンプ | 跑酷, 跳跃 |
| tower | stack, blocks | 積み, ブロック | 叠高, 积木 |

- 요트 주사위: en에는 Yahtzee를 별칭으로 넣지 않았다 (한국 야추와 같은 상표성 이름이라 사용자 결정 2번에 따라 제외). 필요하면 알려 달라
- 확인하지 못한 별칭(굵지 않은 것)은 승인하면 초안으로 두고 원어민 검토 때 고친다

## 3. 승인 때 정리한 것

1. **원카드 zh 이름**: 현지 이름이 없어 "One Card"로 제안했다. 一张牌로 바꿀지 확인 필요
2. **임시 이름 네 개**(세 번 굴리기, 홀로 작은 수, 높낮이 맞히기, 사선 결투): 한국어 이름도 상표 확인 전이다. 이 상태에서 번역 이름을 정해도 되는지는 아래 "설명"을 참고해 결정

## 4. 승인 후 구현 (L4)

- `catalog.ts`의 한국어 문구(이름·한 줄 소개·로비 소개·인원·시간·카테고리 이름·사이트 설명, 약 114개)를 `strings.csv`로 옮기고, 별칭은 언어별 목록으로 둔다
- 한 줄 소개·로비 소개의 en·ja·zh 번역은 이 표와 같이 한다
- 링크 미리보기(`vite.config.ts`, 정적)는 한국어 그대로 둔다 (명세 1장)
- 별칭 검색: 초성 검색은 한국어에만, 다른 언어는 대소문자·공백을 무시한 부분 일치
