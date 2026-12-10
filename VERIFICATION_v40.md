# Android v40 배포 검증

## 대상 및 승인

- 2026-12-11 사용자가 GitHub 배포와 작업 부산물 정리를 승인했다. 폰 업데이트는 당일 퇴근 후 직접 연결할 때 진행한다. 지금 폰 설치·자료 접근은 하지 않는다.
- 작업 브랜치: `codex/hils-handling-minutes`. 기능 수정 커밋: `a3ef6b0`.
- Android 설치판만 배포하며 PWA 원본/main/season2는 변경하지 않는다.
- 현재 단계: v40 공개·비로그인 다운로드 검증·부산물 정리 완료. 소스/APK/태그 커밋 `2227ee7530a7ff68e163a768265fd47877720478`. 폰 설치는 퇴근 후 USB 연결 대기다.

## APK

- 파일: `DeliveryMaster-v40-debug.apk`, 로컬 보관 `.release-artifacts/DeliveryMaster-v40-debug.apk`.
- 크기: 25,462,942바이트.
- SHA256: `45C3DBF759F27AE660A1315FADC11880086AEDD5F98B56B5B868BAFFD41C0BB8`.
- 패키지: `io.github.owenyu9292.deliverymaster`, versionCode13 / versionName0.2.39, 화면 v40.
- 기존 인증서 SHA256: `f7f90c90211f12d16e03ce0381657690b5bd7de06b52f46abad70a795081f164`. v39와 동일하며 QA 별도 패키지가 아닌 기존 앱 업데이트용이다.
- 기존 debug 서명을 유지한다. 서명키 교체나 앱 삭제 없이 업데이트하며 Play Protect 경고가 없음을 보장하는 의미는 아니다.

## 검수

- v40 변경 후 `npm run check`, `npm run build`, `cap copy android`, `gradlew --offline --no-daemon assembleDebug lintDebug` 통과. QA init script 없이 정식 패키지로 빌드했다.
- 앱 lint 오류0/경고17. 기존 리소스·아이콘 등 경고는 남아 있다.
- 숨김 브라우저 재검수: 업무·통계57묶음, 저장·복구22묶음, 키보드 모사16조건 통과. 날짜 조회 화면의 v40 표시도 직접 확인했다.
- 결과: `docs/review-2026-12-11/v40-field-result.json`, `v40-storage-result.json`, `v40-keyboard-result.json`.
- 검수에서 생성한 저장·내보내기 JSON67개는 자동 정리했다. 사용자의 업무 자료는 검수에 쓰지 않았다.
- APK의 app.js / field-app.css / styles.css / index.html SHA256이 최종 dist와 모두 일치한다.
- app.js SHA256: `A1D99168CF94C9AC6B4BB4C53826C40120DD3C26C0451083A297FBA595C0EA21`.
- 기능별 상세와 제한은 `REVIEW_2026-12-11.md`를 참고한다. 실제 Fold7 설치·파일 왕복·절전 복귀·웨일 재등장 경로는 확인 전이다.

## 공개 검증

- GitHub Release ID `477430775`, APK asset ID `862707359`.
- 공개 페이지: https://github.com/owenyu9292/delivery-master-install/releases/tag/v40 . 직접 APK 링크 대신 이 페이지를 전달한다.
- 비로그인 실제 다운로드 성공. 25,462,942바이트, SHA256 `45C3DBF759F27AE660A1315FADC11880086AEDD5F98B56B5B868BAFFD41C0BB8`로 로컬 최종 APK 및 서버 digest와 일치한다. 메모리에서 대조해 중복 다운로드 파일은 남기지 않았다.
- 작업 브랜치와 v40 태그만 푸시했다. 보관용 PWA main은 변경하지 않았다.

## 부산물 정리

- 공개 검증 후 전용 테스트 프로필·임시 DB·중복 빌드 산출물51경로, 17,097파일, 1,846,200,082바이트를 삭제했다. 검증한 대상의 잔여 경로0.
- 삭제 전 실제 절대 경로·프로젝트/임시폴더 경계·Git 추적파일0·재분석 지점0·사용 중 프로세스0을 확인했다. 다른 프로젝트와 일반 브라우저 프로필은 대상에서 제외했다.
- 소스, 의존 라이브러리, 서명키, 실사용 백업, 기존 공개 APK 및 최소 검수 증거는 보존한다.
- 퇴근 후 설치할 최종 v40 APK는 위 로컬 경로에 보존한다.
- `.device-backup`/`.device-qa`의 파일 수·내용 해시와 최종 APK 해시가 삭제 전후 동일하다. 결과: `docs/review-2026-12-11/v40-cleanup-result.json`.
- `dist`/복사된 Android 웹 자원/프로젝트 Gradle 캐시도 재생성 가능한 부산물로 정리했다. 다음 빌드는 `npm run build` → `cap copy android` → Gradle 빌드 순서로 수행한다. 설치만 할 때는 보관한 최종 APK를 그대로 사용한다.
