# 기술 스택 버전 고정 (2026-12-01, head 승인)

`package.json`에 정확한 버전으로 고정했다(`--save-exact`). 버전은 npm registry에서 확인했다(`source-driven-development`).

| 패키지 | 버전 | 이유 |
| --- | --- | --- |
| typescript | 6.0.3 | 최신 7.0.2는 typescript-eslint 8.74의 peer 범위(`<6.1.0`)를 벗어난다. 6.0의 최신 패치를 쓴다 |
| vite | 8.4.0 | 최신. Node `^20.19 \|\| >=22.12` 요구 |
| @vitejs/plugin-react | 6.3.0 | Vite 8 전용(peer `vite ^8`) |
| react, react-dom | 19.3.1 | 최신 |
| vitest | 5.1.2 | 최신. peer `vite ^6.4 \|\| ^7 \|\| ^8` |
| eslint | 10.16.0 | 최신. flat config |
| typescript-eslint | 8.74.0 | 최신. eslint 10을 지원 |
| @eslint/js 10.0.1, globals 17.14.0, eslint-plugin-react-hooks 7.1.1 | — | ESLint 보조 패키지 |
| @types/react 19.3.3, @types/react-dom 19.3.0, @types/node 22.x | — | 타입 정의. Node 22 런타임에 맞춘다 |
| @vitest/coverage-v8 | 5.1.2 | Vitest와 같은 버전. `npm run test:coverage`, src/core·src/systems 라인 80% 기준 (head 승인) |
| zod | 4.6.7 | 최신. `z.prettifyError`, `z.partialRecord`, `z.looseObject`를 쓴다 |
| pixi.js | 8.23.0 | Phase 3에서 설치 예정 |
| @playwright/test | 1.65.1 | Phase 3에서 설치 예정 (컨테이너에는 Chromium이 사전 설치되어 있다) |

## 런타임과 스크립트
- Node 22.18 이상(`engines`). `scripts/*.ts`는 Node 내장 type stripping으로 바로 실행한다. tsx는 쓰지 않는다.
  - 그래서 `tsconfig`에 `erasableSyntaxOnly`와 `allowImportingTsExtensions`를 켜고, import에 `.ts` 확장자를 붙인다.
- `npm run content:build`는 `node --use-env-proxy`로 실행한다. HTTPS 프록시 환경에서 Node fetch가 프록시를 쓰게 하며, 프록시가 없으면 영향이 없다.
- `npm run verify` = test(+커버리지 기준) → typecheck → lint → build. 첫 실패에서 멈춘다.

## 콘텐츠 데이터 출처
- 기본 출처: PokeAPI 공식 정적 데이터 저장소 [PokeAPI/api-data](https://github.com/PokeAPI/api-data)(raw.githubusercontent.com, `master`). pokeapi.co와 같은 `/api/v2` 경로·JSON이다. 개발 컨테이너에서 pokeapi.co가 막혀 있어 미러를 기본값으로 한다.
- `npm run content:build -- --source live`로 pokeapi.co를 쓸 수 있다.
- 응답 캐시는 `.cache/pokeapi/`(gitignore)에 두고, 요청 간격은 100ms다. 출처와 수신 날짜는 `content/generated/meta.json`에 기록한다. 커밋 SHA는 빌드 환경에서 GitHub API에 닿지 않아 기록하지 못했다.
- 미러 경로는 숫자 id만 제공한다. 기술과 location-area는 목록 인덱스(`/api/v2/move/`, `/api/v2/location-area/`)에서 이름 → id를 찾는다.
