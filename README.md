> 2026-09-09: 현재 작업 기준은 `instruction.md`이다. 이 문서의 과거 승인·작업 절차·모델·배포 규정은 강제하지 않는다. 기능 및 작업 이력은 참고용으로 보존하며, 수정 대상은 Android 인스톨판뿐이다.

# delivery-master-install

[Android v41 설치판](https://github.com/owenyu9292/delivery-master-install/releases/tag/v41) · [업데이트 방법](downloads/README.md)

v41은 이전 일일 리포트를 조회하고, 통계에 날짜와 요일을 함께 표시하며, 마감 누락일의 추정 시각과 실제 마감 평균을 구분합니다. [v41 동작 및 검수 기록](VERIFICATION_v41.md)을 참고하세요.

Android 빌드는 `npm run build` 후 `npx cap sync android`로 플러그인 등록 파일을 생성하고 android 폴더에서 `gradlew --offline --no-daemon assembleDebug lintDebug`를 실행합니다. 웹 파일만 복사하면 깨끗한 작업 폴더에서 SQLite 연결이 누락될 수 있습니다.

## Current Folder Role

This folder is the Android install app source-of-truth and GitHub APK distribution repository for the Delivery Master app line inside:

`C:\Codex55Workspace\delivery-master\delivery-master-install-deploy`

The previous source folder was:

`C:\#WORKSPACE\AI_HUB\AI_WORKSPACE\PROJECTS\delivery-master-install`

That previous folder is only the migration source. Future coding work must happen in this repository after the source files are migrated here.

## Source And Build Layout

Expected source files in this repository:

- `src/`
- `scripts/`
- `test/`
- `public/`
- `package.json`
- `tsconfig.json`
- project rule and tracking markdown files

Legacy web/PWA publish files (not the formal app update target):

- `index.html`
- `styles.css`
- `sw.js`
- `manifest.webmanifest`
- `assets/app.js`
- `assets/app.js.map`

Build output is generated from the source and then reflected into the publish files.

## Quarantined Snapshot

`current-source/`

`current-source/` is not the real source and is not a deploy target. It is a quarantined snapshot copied from an older mixed workspace while the folder structure was being untangled.

It may contain older PWA files:

- `current-source/index.html`
- `current-source/css/`
- `current-source/js/`
- `current-source/sw.js`
- `current-source/manifest.json`
- `current-source/docs/install-app/`

Do not copy `current-source/` over the publish root.

The old Season2 PWA folder is not part of this install app source and must not be touched unless the user explicitly requests it.

## Android Install Direction

- The Android install app source in this repository is the formal source-of-truth.
- Android installation builds use the domain, UI, and app source in this repository.
- Capacitor 8 and a SQLite-backed `DayStore` are implemented behind runtime platform selection.
- PWA IndexedDB data moves through one verified full-backup import and is not assumed to transfer automatically.
- The Android project and APK use package ID `io.github.owenyu9292.deliverymaster`; formal updates are published through GitHub APK download/install.
