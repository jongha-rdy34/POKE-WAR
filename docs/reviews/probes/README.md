# 리뷰 프로브 (2026-12-01 Phase 1~3 리뷰의 재현 스크립트)

이 폴더는 `claude/review-agent`에만 있고, 스크립트는 **리뷰 대상(`claude/engineering-agent`) 체크아웃**의 `src/`를 import한다. 다음처럼 대상 체크아웃에 복사해서 쓴다.

```
git checkout claude/engineering-agent   # 또는 확인할 커밋
git checkout origin/claude/review-agent -- docs/reviews/probes && git reset -q docs/reviews/probes   # 복사만 하고 스테이징하지 않음
```

모든 명령은 **저장소 루트**에서 실행한다. Node 22.18 이상(TS 직접 실행), `npm ci`가 끝난 상태여야 한다.

| 스크립트 | 실행 | 확인하는 것 (리포트 항목) |
| --- | --- | --- |
| `save-probe.ts` | `node docs/reviews/probes/save-probe.ts` | 전체 시스템 왕복, 경험치 곡선 정수 대조, 조작 세이브 12종 수용 여부(I2), 전투 JSON 왕복 결정성. 1번 줄의 `false`는 키 순서 차이(N1)라서 결함이 아니다. 깊은 비교는 `roundtrip.ts`로 본다 |
| `roundtrip.ts` | `node docs/reviews/probes/roundtrip.ts 2` | 24개월 진행 중 12개월 차에 저장·불러오기 → 깊은 비교 동일 여부. 인자는 AI의 월간 모의전 횟수 |
| `evolution-branch.ts` | `node docs/reviews/probes/evolution-branch.ts` | 분기 레벨 진화 결과(I4), 콘텐츠 파싱 시간 |
| `mutate.sh` | `bash docs/reviews/probes/mutate.sh` | 규칙 변이 19종을 하나씩 적용하고 `vitest`를 돌린 뒤 원래대로 되돌린다. `SURVIVED`가 테스트 공백이다(I3). 실행 전후로 `git status`가 깨끗한지 확인한다 |
| `layout.cjs` | 먼저 `npm run build && npx vite preview --port 4173 &`, 다음에 `node docs/reviews/probes/layout.cjs` | 창 크기 4종에서 캔버스와 컨트롤의 아래 끝 위치(I1), 스프라이트 요청 URL(후면 지적). 스크린샷은 `review-shots/`에 저장된다 |
| `zoom.cjs` | 위와 같음 | 아군·적 스프라이트 확대 캡처 |
| `leak.cjs` | 위와 같음 | `?debug=battle`에서 전투 40회 재생 → 힙 크기, canvas 수, WebGL 경고 수(N10) |
| `keyboard.cjs` | 위와 같음 | 진형 격자 접근성 트리와 방향키 동작, 재생 컨트롤 트리(I6) |

- `mutate.sh`의 변이 문자열은 `7091437` 기준이다. 코드가 바뀌어 문자열을 찾지 못하면 Python assert로 멈추고 파일은 복구된다. 그 항목만 새 코드에 맞게 고친다.
- `.cjs` 파일은 사전 설치된 `playwright`를 쓴다(`require('playwright')`). 다른 환경에서는 `@playwright/test`의 chromium을 쓴다.
- 끝나면 `rm -rf docs/reviews/probes review-shots`로 지워서 대상 브랜치를 깨끗하게 둔다.
