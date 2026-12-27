# 배송마스터 Android 다운로드

## 현재 공개판

[GitHub v41.1 릴리스 페이지](https://github.com/owenyu9292/delivery-master-install/releases/tag/v41.1)의 Assets에서 `DeliveryMaster-v41.1-debug.apk`를 받습니다. 직접 APK 링크 대신 이 페이지를 사용합니다.

- versionCode15 / versionName0.2.41, 화면 v41.1.
- SHA256: `54EE09401702F3B46FBF59063D773029ABBF3131636B51C9315760BD7E111E22`.
- 로컬 USB 설치용 최종 파일: `.release-artifacts/DeliveryMaster-v41.1-debug.apk`.
- 기존 앱 삭제 없이 업데이트합니다. 이 폴더에 남아 있는 v31~v38 파일은 과거 보관본이며 최신 배포 파일이 아닙니다.

## 과거 v31 보관 기록

- 파일: `DeliveryMaster-v31-debug.apk`
- 앱 버전: `0.2.30-android-install` / Android versionCode `4`
- 패키지 ID: `io.github.owenyu9292.deliverymaster`
- SHA-256: `888B0998585E29B0E37CECE928ED6C9833EFE6241C53E4F383418277296CF639`

## 업데이트 방법

기존 앱을 삭제하지 말고 이 APK를 열어 **업데이트**를 선택합니다.
같은 package ID와 debug 서명을 유지하므로, 정상 설치되면 기존 SQLite 기록을 유지합니다.

이 파일은 현장 테스트용 debug APK입니다. release 서명키 전환은 별도 데이터 이전 계획과 함께 진행합니다.
