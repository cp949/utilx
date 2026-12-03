# 브라우저 검증

Node 단위 테스트(`pnpm test`)와 정적 검사(`pnpm check:escompat`)가 확인하지 못하는 동작을 실제 브라우저에서 확인한다. 이 검증은 `pnpm verify`에 포함되지 않는다. 결과는 정적 게이트와 독립해서 보고한다.

## 증거 구분

| project           | 브라우저                                 | 의미                                                                  |
| ----------------- | ---------------------------------------- | --------------------------------------------------------------------- |
| `chromium-latest` | Playwright가 관리하는 최신 Chromium      | 최신 브라우저 회귀 검증. Chrome 75 하한의 증거가 아니다               |
| `chrome83`        | podman 컨테이너의 Chromium 83.0.4103.116 | 구형 브라우저 회귀 검증. Playwright 버전별 결과는 아래 표에 기록한다  |
| (없음)            | Chrome 75                                | 실행하지 않았다. 하한(75)은 `check:escompat`의 정적 검사로만 확인한다 |

Chrome 75를 실행하지 못하는 이유는 Playwright가 페이지 생성 때 호출하는 CDP `Browser.setDownloadBehavior`가 Chrome 82부터 있기 때문이다. Chrome 75를 실행하려면 Playwright를 쓰지 않는 별도 구동 방식이 필요하다. 이 저장소는 그 비용을 아직 조사하지 않았다.

## 실행

```sh
pnpm test:browser            # 최신 Chromium
pnpm test:browser:chrome83   # Chrome 83 컨테이너(podman 필요)
```

- 두 명령은 `pnpm build`를 먼저 실행한다. fixture는 `packages/utilx/dist`를 번들러 없이 그대로 로드한다.
- 최신 Chromium이 없으면 `pnpm exec playwright install chromium`을 실행한다.
- Chrome 83 이미지는 `docker/chrome83/Dockerfile`이다. 빌드에 `snapshot.debian.org`와 `nodejs.org` 접속이 필요하다.
- 실행마다 `test-results/browser-report-<project>.json`을 만든다. 이 파일은 gitignore 대상이다. 브라우저 버전, OS, origin, 권한 조건 중 하나라도 비면 실행이 실패한다.

## CI 실행

`Release Readiness`는 PR에서 대상 브랜치의 기준 커밋을, `main` push에서 push 전 커밋을 체크아웃 결과와 비교한다. Web·비동기·cleanup 소스, 진입점, 배포 패키지·빌드 설정, E2E와 실행기, 의존성 파일, 워크플로가 바뀌면 최신 Chromium 시나리오를 실행한다. 비교할 커밋이 없는 경우에도 실행한다.

실행 결과는 해당 워크플로의 `browser-report-chromium-latest` artifact에 JSON으로 남는다. Chrome 83은 아래 버전 변경 절차에 따라 별도로 실행한다.

## Playwright 버전 변경

1. 갱신 전 `package.json`과 `pnpm-lock.yaml`의 `@playwright/test` 버전을 확인한다. 기존 결과가 없거나 테스트 입력이 바뀌었으면 기존 버전으로 두 브라우저 검사를 실행한다.
2. 후보 버전으로 `pnpm test:browser`와 `pnpm test:browser:chrome83`을 순서대로 실행한다. 두 검사 모두 fixture 포트 `4601`을 사용한다. `pnpm verify`는 브라우저 검사를 포함하지 않는다.
3. 전후 실패를 시나리오와 오류 메시지로 대조한다. 새 실패가 생기면 원인을 확인하기 전까지 기존 버전을 유지한다. 실패가 재현되면 해당 버전, 브라우저 버전, 통과·실패·건너뜀 수를 아래 기록에 추가한다. 테스트 실행 전 막힌 경우에는 막힌 단계와 미실행 범위를 기록한다.

클릭 전 검사를 그대로 실행한 Chrome 83에서는 Playwright `1.65.0`과 `1.65.2` 모두 클릭 시나리오 15개가 `TypeError: element.checkVisibility is not a function`으로 실패했다. 현재 fixture는 [클릭 검증 방식](#클릭-검증-방식)에 따라 이 제한을 처리한다.

## 자동화한 시나리오

| 영역            | 시나리오 수 | 확인 내용                                                                                                                                              |
| --------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 다운로드        | 7           | 실제 클릭으로 `downloadBlob`(ASCII·한글 파일명, 0~255 바이트), `downloadText`(한글 UTF-8, `mimeType`), `downloadUrl`(이름 지정·생략)의 파일명과 바이트 |
| 이벤트 cleanup  | 4           | capture `true`·`false`·객체 등록 후 해제, capture·bubble 한쪽만 해제, 등록 뒤 옵션 변경, 호출 순서                                                     |
| object URL 수명 | 4           | `downloadBlob`의 40000ms 해제(`page.clock`), `ObjectUrlRegistry`의 acquire·release·revoke·revokeAll·close를 `fetch`로 확인                             |
| 클립보드        | 3           | 권한 허용(쓰기 후 읽기), 권한 거부, 비보안 origin                                                                                                      |
| 프레임 완료     | 2           | 동기 코드 이후·먼저 등록한 rAF 콜백 이후 완료, `await`마다 프레임 1회 이상 경과                                                                        |

## 클릭 검증 방식

Playwright 1.65의 클릭 전 검사는 `element.checkVisibility()`를 호출한다. Chrome 83에는 이 API가 없다.

- Chromium 105 미만에서는 `e2e/fixtures.ts`가 `page.click`에 `force: true`를 붙인다.
- `chrome83`은 보임·활성·가려짐 같은 클릭 전 검사를 하지 않는다. `chromium-latest`는 검사를 유지한다.
- 클릭 입력은 실제 마우스 이벤트다. 클립보드와 다운로드에 필요한 user activation이 유지된다.
- `locator.click`, `locator.evaluate` 같은 locator 조작은 `chrome83`에서 같은 에러로 실패한다. 새 시나리오의 클릭은 `page.click`을 쓴다.

## 다운로드 검증 방식

Chrome 83에는 Playwright가 쓰는 CDP 이벤트 `Browser.downloadWillBegin`이 없어 `download` 이벤트가 오지 않는다. 두 project가 같은 경로를 쓰도록 `e2e/fixtures.ts`의 `captureDownload`가 CDP `Browser.setDownloadBehavior`로 저장 위치를 임시 디렉터리로 정하고, 브라우저가 디스크에 저장한 파일의 이름과 바이트를 읽는다. 파일명은 브라우저가 실제로 정한 값이다.

Chrome 83 컨테이너는 `LANG=C.UTF-8`이 필요하다. 로케일이 없으면 한글 파일명을 `download`로 바꿔 저장한다. 이는 컨테이너 환경의 문제이고 utilx 동작이 아니다.

## 실행 조건

| 항목   | 값                                                                                                                                                                           |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| origin | 보안 컨텍스트 `http://127.0.0.1:4601`. 비보안 컨텍스트 `http://insecure.test:4601`(`--host-resolver-rules`로 `127.0.0.1`에 매핑)                                             |
| 권한   | `none`(권한을 바꾸지 않음), `granted`(`clipboard-read`·`clipboard-write` 허용), `denied`(`grantPermissions([])`로 모두 거부). 시나리오마다 리포트의 `permissions`에 기록한다 |
| 모드   | 헤드리스. 시나리오마다 새 컨텍스트를 쓴다                                                                                                                                    |

## Playwright 버전별 실행 기록

| 실행일(KST) | `@playwright/test` | project           | Chromium 버전   | 클릭 보정 fixture | 통과 / 실패 / 건너뜀 |
| ----------- | ------------------ | ----------------- | --------------- | ----------------- | -------------------- |
| 2026-10-19  | `1.63.0`           | `chromium-latest` | `153.0.8010.12` | 적용 전           | 20 / 0 / 0           |
| 2026-10-19  | `1.63.0`           | `chrome83`        | `83.0.4103.116` | 적용 전           | 20 / 0 / 0           |
| 2026-11-27  | `1.65.1`           | `chromium-latest` | `159.0.8154.6`  | 적용 후           | 20 / 0 / 0           |
| 2026-11-27  | `1.65.1`           | `chrome83`        | `83.0.4103.116` | 적용 후           | 20 / 0 / 0           |
| 2026-12-04  | `1.65.0`           | `chrome83`        | `83.0.4103.116` | 적용 전           | 5 / 15 / 0           |
| 2026-12-04  | `1.65.2`           | `chromium-latest` | `159.0.8154.6`  | 적용 전           | 20 / 0 / 0           |
| 2026-12-04  | `1.65.2`           | `chrome83`        | `83.0.4103.116` | 적용 전           | 5 / 15 / 0           |
| 2026-12-04  | `1.65.2`           | `chromium-latest` | `159.0.8154.6`  | 적용 후           | 20 / 0 / 0           |
| 2026-12-04  | `1.65.2`           | `chrome83`        | `83.0.4103.116` | 적용 후           | 20 / 0 / 0           |

- `1.63.0` 결과는 `e3ca630` 시점의 기록이다. 최신 Chromium은 Ubuntu 22.04.5 LTS에서 실행했다.
- `1.65.1` 결과는 `607c41f` 시점의 기록이다. 클릭 fixture를 적용했으며, 최신 Chromium은 Ubuntu 26.04.1 LTS x64, 커널 `7.0.0-44-generic`에서 실행했다.
- 2026-12-04 병합 전 `1.65.2`의 최신 Chromium은 Ubuntu 24.04.5 LTS에서 실행했다. Chrome 83 이미지 재빌드가 시간 초과되어 `1.65.0`과 `1.65.2`의 Chrome 83 검증에는 동일한 기존 Debian GNU/Linux 10 (buster) 이미지를 사용했다. fixture 서버를 호스트에서 먼저 시작하고 임시 Playwright 설정으로 재사용했다.
- 2026-12-04 병합 후 두 프로젝트를 다시 실행했다. 최신 Chromium은 Ubuntu 24.04.5 LTS에서 실행했고, Chrome 83은 앞선 검증과 동일한 기존 이미지를 사용했다. 두 프로젝트 모두 호스트 fixture 서버를 재사용했다.
- 2026-10-19 및 2026-12-04 검증은 WSL2 x64, 커널 `6.6.114.1-microsoft-standard-WSL2`에서 실행했다.
- Chrome 75 실행과 `1.65.0`의 2026-12-04 최신 Chromium 비교는 미실행이다.

## 수동 시나리오

자동화하지 않은 항목이다. "실행 여부"는 마지막으로 수동 실행한 결과를 적는다. 아직 실행하지 않았으면 `미실행`이다.

| ID  | 시나리오                                                                   | 절차                                                                                                                                                                                                                                 | 기대 결과                                                                                                                                                  | 실행 여부 |
| --- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| M1  | 숨김 탭에서 `nextAnimationFrame()`은 탭이 다시 보일 때까지 완료되지 않는다 | fixture를 열고 콘솔에서 `__utilx.nextAnimationFrame().then(() => console.log("done"))`을 실행한 뒤 다른 탭으로 전환한다                                                                                                              | 전환 중에는 `done`이 출력되지 않고, 돌아오면 출력된다                                                                                                      | 미실행    |
| M2  | 사용자 활성화 없이 호출한 `copyTextToClipboard`                            | 콘솔에서 `__utilx.copyTextToClipboard("x").then((r) => console.log(r, document.hasFocus()))`를 실행한다                                                                                                                              | 브라우저와 권한 상태에 따라 `true` 또는 `false`다. 개발자 도구에 포커스가 있으면 `document.hasFocus()`가 `false`라 M3 조건과 겹친다. 두 값을 함께 기록한다 | 미실행    |
| M3  | 문서 포커스가 없을 때 `copyTextToClipboard`                                | 콘솔에서 `setTimeout(() => __utilx.copyTextToClipboard("x").then(console.log), 3000)`을 실행하고 3초 안에 주소창을 클릭한다. 복사 버튼 클릭은 `writeText`를 클릭 중에 동기 호출하므로 클릭 뒤 포커스를 옮겨도 이 조건을 만들 수 없다 | `false`(문서 포커스 없음으로 `writeText`가 거부됨)                                                                                                         | 미실행    |
| M4  | Chrome 75에서 클립보드 정책 차이                                           | Chrome 75 실행 파일로 fixture를 열고 복사 버튼을 누른다                                                                                                                                                                              | 권한 모델이 달라 결과가 다를 수 있다. 결과를 기록한다                                                                                                      | 미실행    |
| M5  | 다른 출처 URL의 `downloadUrl`                                              | 다른 출처의 URL을 `downloadUrl`에 넘긴다                                                                                                                                                                                             | `download` 속성이 무시되어 내려받지 않고 이동할 수 있다. 서버가 `Content-Disposition: attachment`를 보내면 내려받는다                                      | 미실행    |
| M6  | Chrome 75에서 fixture 전체                                                 | Chrome 75로 `http://127.0.0.1:4601`을 열고 `pnpm test:browser`의 시나리오를 손으로 따라 한다                                                                                                                                         | Chrome 83과 같은 결과                                                                                                                                      | 미실행    |
