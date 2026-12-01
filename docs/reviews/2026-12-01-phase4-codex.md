# Phase 4 코드 리뷰 — 2026-12-01

적용 스킬: using-agent-skills · code-review-and-quality · security-and-hardening · performance-optimization · accessibility-engineering · test-driven-development · code-simplification (정적 검토 범위)

**Request changes (잠정)** · Critical 0 · Important 1 · Nit 1  
대상: `claude/engineering-agent` @ `07b155a66396cfccc225cb27c6b03da733b939e2`. 4C 작업표 C1~C5 완료 표시를 확인해 정적 검토 범위에 포함했다. 전체 검증을 마치지 않았으므로 지적 개수는 현재 확인분이다.

## 검증 상태

| 명령 | 이번 리뷰 |
| --- | --- |
| npm ci | 미실행 |
| npm run verify | 미실행 |
| npm run test:e2e -- --trace off | 미실행 |
| npm run sim -- --seed 1 --turns 36 --check-determinism | 미실행 |
| npm run sim -- --battle-bench | 미실행 |

로컬 Git은 GitHub 프록시 연결에 실패했고, 로컬 기존 체크아웃은 7091437이다. GitHub 파일을 이용한 별도 실행용 작업본 생성 호출은 승인되지 않았다. 지정 SHA는 GitHub 연결에서 확인하고 정적으로 읽었다. 구버전 세이브 왕복, 추가 변이 5~10개, 브라우저 누수·레이아웃은 실행하지 않았다. 재현 스크립트 변경도 없다.

대상 커밋의 4C 개발 보고에는 테스트 351개, E2E 7개, 결정성 true, 불변식 위반 0, 가장 느린 턴 22~40ms, 10:10 최대 20ms가 기록되어 있다. 개발 보고 전쟁 벤치는 평균 418틱과 시간 제한 2.8%로 목표 범위에 있다. 물리 승률은 평균 58.2%, 시드별 55~61%로 일부 시드가 상한 60%를 넘었다. 모두 개발 측 측정값이다.

## RF 회귀

| 항목 | 판정 | 정적 확인 및 남은 검증 |
| --- | --- | --- |
| RF1 / I1 | 미검증 | 1280×720·1366×768에서 실제 컨트롤 경계 측정 필요 |
| RF2 / I2 | 미검증 | 콘텐츠 교차 검증 경로 확인. 악성·손상 케이스 수용 여부 실행 필요 |
| RF3 / I3 | 미검증 | 이전에 살아남은 7종 모두 재실행 필요 |
| RF4 / I4 | 미검증 | 배루키·개무소·성별 분기 실행 확인 필요 |
| RF5 / I5 | 정적 확인 | Roster.tsx:63~70에 확인 후 방출하는 경로가 있다. UI 동작 실행 필요 |
| RF6 / I6 | 정적 확인 | PreBattle.tsx:133~150의 이름 있는 버튼과 League.tsx:44~45의 비활성 사유 연결 확인. 키보드와 화면 낭독기 검증 필요 |

해결·부분 해결·미해결 최종 판정은 프로브 실행 후 확정한다.

## 지적

### Important — 휘웅·봄이의 관장 실패 면제가 사천왕·챔피언까지 적용됨

[src/systems/league/challenge.ts:64–70](https://github.com/jongha-rdy34/POKE-WAR/blob/07b155a66396cfccc225cb27c6b03da733b939e2/src/systems/league/challenge.ts#L64-L70)에서 `fail`은 관장의 자녀 능력만 검사한다. [연전 실패 경로](https://github.com/jongha-rdy34/POKE-WAR/blob/07b155a66396cfccc225cb27c6b03da733b939e2/src/systems/league/challenge.ts#L114-L123) 역시 같은 함수를 부른다. V1 SPEC의 리그 실패 규칙은 포켓달러 −20%이고, [트레이너 능력](https://github.com/jongha-rdy34/POKE-WAR/blob/07b155a66396cfccc225cb27c6b03da733b939e2/docs/design/03-trainers-draft.md#L47)은 관장 도전에 한해 면제를 명시한다.

재현 절차(미실행): 휘웅 또는 봄이로 배지 8개, 포켓달러 100 이상, 약한 출전팀으로 사천왕에 도전해 첫 전투에서 패배한다. 코드상 포켓달러가 유지되며 실패 로그 penalty는 0이다. 기존 관장 실패 면제는 유지하고, 실패 종류를 명시해 연전 패널티를 적용한다. 기존 휘웅 관장 면제 테스트와 별도로 휘웅·봄이 연전 패배에서 자원 감소를 단언한다.

### Nit — 볼트태클 무적 플래그가 실제 피해 판정에 관여하지 않음

[src/systems/battle/simulate.ts:175–187](https://github.com/jongha-rdy34/POKE-WAR/blob/07b155a66396cfccc225cb27c6b03da733b939e2/src/systems/battle/simulate.ts#L175-L187)에서 돌진 이동과 명중이 같은 동기 호출에서 끝난다. 무적 플래그는 이동 이후 켜지고, 해당 유닛의 공격 직후 꺼진다. 사이에 적의 행동이 실행되지 않는다. 재현 절차(미실행): 원거리에서 적과 볼트태클의 공격 준비가 동시에 끝나는 시드를 두고 이벤트 순서를 확인한다. 같은 행동 구간에는 적 공격 이벤트가 삽입되지 않는다. 즉시 돌진·명중이 의도라면 원자적 처리로 무적 요구를 충족한다는 점을 테스트와 문서로 고정하고 불필요한 플래그를 제거할 수 있다.

## 좋았던 점과 남은 검증

코어 턴의 훅에 항해 도착과 승패 판정을 연결했고, UI와 리그가 동일 전투 엔진을 활용한다. 저장 스키마 7과 이전 버전 이전 경로가 있고, 사용자 진형 선택에는 셀의 상태와 위치를 설명하는 버튼 이름이 있다. 전체 판정을 마치려면 지정 SHA에서 명령 5개, RF 프로브, 신규 규칙 변이와 재생 누수 검증을 실행하고, 기술표 전수 대조와 성능·결정성 수치를 독립 확인해야 한다.
