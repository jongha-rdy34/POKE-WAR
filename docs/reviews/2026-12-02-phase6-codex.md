# Phase 6 Codex 리뷰

적용 스킬: using-agent-skills · code-review-and-quality · performance-optimization · security-and-hardening · test-driven-development · code-simplification

**Request changes · Critical 0 · Important 3 · Nit 0**

대상 `claude/engineering-agent` @ `f7f46f026df856e7243b98ee9b346eee17bd8222`. Linux에서 해당 SHA로 체크아웃했다.

| 검증 | 결과 |
|---|---|
| npm ci | 통과 |
| npm run verify | 428개 통과, 라인 98.85%, 타입·lint·빌드 통과 |
| npm run test:e2e | 실행 실패. Chromium 미설치, 다운로드도 실패 |
| sim --seed 1 --turns 36 --check-determinism | 결정성 true, 4427876f17591fba, 불변식 0, AI 81.18ms |
| sim --seeds 10 --seed 1 | AI 최대 121ms, 총 침공 40건, 타 진영 전쟁 6/10판, 퀘스트 1건, A7d 자체 판정 pass |
| sim --ai-accuracy | 전쟁 79.5→89.5%, 리그 85.5→96.5%(모의 적용) |
| 저장 왕복 | AI 포함 18개월 경계 깊은 비교 일치 |

### P5R
| 항목 | 결과 |
|---|---|
| R1 | 이전 프로브에서 진압 후 승리 부대 보존 |
| R2 | pending/active/cleared, 대체 및 재시도 코드 확인. 이전 프로브에서 미진압 단계 건너뜀 차단 |
| R3 | 반란·소봉기 기존 세력 거점 제외 확인 |
| R4 | v11→v12 및 퀘스트 증거 검증 경로 정적 확인 |
| R5 | suppressRelief 40 확인 |
| R6 | 12×6, 3열 및 NPC 보스 진형 필드 확인. 브라우저 확인은 미완료 |
| N1/N2 | 중복 성능 테스트 정리와 능력 데이터화 확인 |

### 지적
1. **Important · 상대 주둔 부대의 비공개 HP 사용(A9).** [침공 예측](https://github.com/jongha-rdy34/POKE-WAR/blob/f7f46f026df856e7243b98ee9b346eee17bd8222/src/ai/domains/military.ts#L144)은 [실전 전투 구성](https://github.com/jongha-rdy34/POKE-WAR/blob/f7f46f026df856e7243b98ee9b346eee17bd8222/src/systems/conquest/invade.ts#L122)을 재사용해 실제 HP를 가져온다. [정찰 화면](https://github.com/jongha-rdy34/POKE-WAR/blob/f7f46f026df856e7243b98ee9b346eee17bd8222/src/ui/panels/Scouting.tsx#L9)은 종과 레벨만 공개한다. 같은 종·레벨·배치에서 상대의 현재 HP만 바꿔도 [예측식](https://github.com/jongha-rdy34/POKE-WAR/blob/f7f46f026df856e7243b98ee9b346eee17bd8222/src/ai/strength.ts#L63)의 확률이 달라진다. 정찰과 AI가 같은 공개 데이터 모델을 쓰게 하고 비공개 HP 차이에 대해 예측이 불변임을 검증한다.
2. **Important · 월 행동 상한과 A7d 집계가 후보 묶음을 센다.** [플래너](https://github.com/jongha-rdy34/POKE-WAR/blob/f7f46f026df856e7243b98ee9b346eee17bd8222/src/ai/plan.ts#L87)는 후보 실행마다 한 슬롯과 trace 한 건만 기록한다. [포획 후보](https://github.com/jongha-rdy34/POKE-WAR/blob/f7f46f026df856e7243b98ee9b346eee17bd8222/src/ai/domains/power.ts#L25)는 한 호출에서 여러 포획 및 방출 명령을 실행할 수 있다. 유효 조우가 여러 개인 달의 명령 로그와 trace를 비교하면 단위 차이를 확인할 수 있다. 명령별 예산·집계를 적용하거나 묶음을 지표 단위로 명세하고 실제 명령 분포를 별도로 보고한다.
3. **Important · 훈련장에도 수확 체감 면제가 생긴다(A7c).** [경제 후보](https://github.com/jongha-rdy34/POKE-WAR/blob/f7f46f026df856e7243b98ee9b346eee17bd8222/src/ai/domains/economy.ts#L58)는 전력 보강 상태면 훈련장 투자 체감을 제거한다. 연패나 장기 정체 후 최근 훈련장 투자 이력이 있는 상태에서 후보 점수를 대조한다. 연구 Lv3 퀘스트만 면제하고 보강은 별도 우선순위로 반영한다.

### 테스트 품질과 남은 범위
격리 복사본에서 변이 5종을 실행했다. 연패 임계 상승 제거, 수확 체감 제거, 냉각 제거, 모의 예산 차감 제거는 AI 테스트가 탐지했다. 휴전 침공 차단 제거는 AI 테스트 묶음에서 생존했다. 시스템 테스트에는 commandBlocker의 휴전 단언이 있다. AI 명령 결과까지 보는 통합 테스트가 이 경계를 보강할 수 있다.

고정 키 정렬과 로그 기반 연패, 독립 모의 시드, 검증된 Command 호출을 확인했다. 모의 상한 4회는 진영별 월 단위이며 50ms 시간 상한을 실행 중 측정하지 않는다. 표본 최대 121ms는 1초 미만이지만 최대 부대·휴전·다수 봉기 합성 경로는 별도 측정하지 않았다. A4 중열 근접 돌격·원거리 유지 설정을 확인했다. 수동 역할과 전원 원거리 진형은 브라우저에서 재검증하지 못했다. 전력식의 모든 역할·위치 배율을 개별 대조하지 않았다.
