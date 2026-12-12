# ChatGPT 웹에서도 딥시크짱과 함께하기

Mac에서 실행 중인 딥시크짱이 Google Chrome의 [ChatGPT](https://chatgpt.com/) 답변에 맞춰 반응합니다. Codex만 쓸 때는 이 설정을 건너뛰세요.

1. [웹_연동_등록.command](./웹_연동_등록.command)를 Finder에서 두 번 클릭합니다. 이 Mac의 현재 사용자에게만 연결 프로그램을 등록합니다. macOS의 `/usr/bin/python3`가 필요합니다.
2. Chrome 주소창에 `chrome://extensions`를 입력하고 **개발자 모드**를 켭니다.
3. **압축해제된 확장 프로그램을 로드합니다**를 누르고 [extension 폴더](./extension/)를 선택합니다. 이 폴더는 그대로 두세요.
4. 이미 열려 있던 ChatGPT 탭을 새로고침하고 질문을 보내 보세요. 확장 아이콘을 클릭하면 채팅을 보내지 않고도 인사로 연결을 시험할 수 있습니다. **!** 표시가 뜨면 1단계를 다시 실행한 뒤 새로고침하세요.

Chrome에서 답변 시작·진행·완료·오류·중단을 화면의 버튼과 상태 표시로 감지합니다. ChatGPT 화면이 바뀌면 일부 반응이 누락될 수 있습니다. 여러 탭에서 동시에 답변을 생성하면 진행 중인 탭을 우선합니다.

확장 프로그램은 Chrome의 Native Messaging으로 상태 한 단어만 전송합니다. 대화나 입력 내용, 주소, 탭 ID를 파일로 남기지 않으며 별도 서버를 사용하지 않습니다. 연결 프로그램은 상태와 갱신 시각만 `~/Library/Application Support/DeepSeekChan Codex/web-state.json`에 기록합니다. 진행 중에는 약 4초마다 갱신합니다.

**해제하려면** Chrome 확장 프로그램 관리에서 ‘딥시크짱 · ChatGPT 웹 연동’을 삭제한 뒤 [웹_연동_해제.command](./웹_연동_해제.command)를 두 번 클릭하세요. Codex용 캐릭터는 그대로 유지됩니다.

## 개발용 확인

이 폴더에서 `/usr/bin/python3 tests/native.py`와 `node tests/relay.cjs`를 실행하면 임시 홈 폴더와 모의 포트로 등록·해제, 파일 권한과 여러 탭의 상태를 확인할 수 있습니다. Playwright와 Google Chrome이 설치되어 있으면 `node tests/ui.cjs`로 모의 화면도 확인할 수 있습니다.
