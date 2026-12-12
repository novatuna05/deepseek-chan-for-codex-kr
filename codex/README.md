# 딥시크짱과 Codex 같이 쓰기 🐳

맥 화면 위에서 원작의 전신 캐릭터가 Codex 작업에 맞춰 반응해요. **별도 창**이라 ChatGPT나 Codex를 업데이트해도 앱을 다시 패치할 필요가 없어요.

## 처음 한 번

1. [저장소 ZIP](https://github.com/novatuna05/deepseek-chan-for-codex-kr/archive/refs/heads/main.zip)을 풀거나 이 포크를 복제하세요.
2. 폴더 맨 위의 [Codex_실행.command](../Codex_실행.command)를 실행하세요. 터미널에서 해당 폴더로 들어가 `/bin/zsh ./Codex_실행.command`로도 시작할 수 있어요.
3. 첫 실행 때 GitHub의 [공식 Electron 45.7.0](https://github.com/electron/electron/releases/tag/v45.7.0)을 내려받고 SHA-256을 확인해요. 다운로드는 약 120MB입니다. 이후에는 사용자 응용 프로그램 폴더의 **딥시크짱**으로 다시 열 수 있어요.
4. Codex에 평소처럼 작업을 맡겨 보세요. 시동 인사 뒤에 작업 중 표정이 나오고, 끝나면 완료 또는 오류 반응이 나와요.

macOS Apple Silicon에서 확인했어요. Intel용 다운로드 경로도 있지만 Intel 실기는 미검증이에요. 서명·공증된 배포 앱은 제공하지 않아요. 이 포크는 Codex 모델 설정, 프록시, 로그인 항목을 바꾸지 않아요.

## 같이 놀기

| 원하는 동작 | 조작 |
| --- | --- |
| 옮기기 | 어깨를 1초 정도 누른 뒤 움직이거나 마우스 좌우 버튼을 함께 눌러 드래그 |
| 크기·옷 조절 | 캐릭터 우클릭 → 설정, 또는 메뉴 막대 🐳 → 크기와 옷 설정 |
| 조용히 작업 | 🐳 → 작업 말풍선 끄기. 직접 만졌을 때의 반응은 유지돼요. |
| 화면에서 찾기 | 🐳 → 화면 오른쪽 아래로 옮기기 |
| 숨기기·다시 부르기 | 🐳 → 잠시 숨기기 또는 다시 부르기 |
| 끄기 | 🐳 → 딥시크짱 종료 |
| ChatGPT 웹 연동 | [선택 사항인 Chrome 확장 프로그램 설치](chrome/README.md) |

## 읽는 정보와 한계

- 로컬 `~/.codex/thread_history_1.sqlite`를 읽기 전용으로 열어요. 약 1초 간격으로 최상위 작업의 상태, 시각, 최근 항목 종류를 확인합니다. 항목과 작업을 연결할 때만 내부 ID를 비교하고, 대화 본문·명령 인수·추론·인증 정보는 조회하지 않아요.
- 로컬 Codex의 여러 대화가 대상이에요. 최근 활동의 도구 종류를 보고 반응하므로 실제 실행보다 늦을 수 있어요. 중단은 완료로 표시하지 않아요. 승인 대기, 음성 합성, 추론 번역, 앱 내부 테마는 이 모드에 포함되지 않아요.
- 기존 캐릭터에 내장된 대사를 사용해요. GPT 요청은 추가로 보내지 않아요. 펫 창의 HTTP 및 웹소켓 요청은 차단합니다.
- Codex의 공식 확장 API가 아닌 로컬 기록 형식에 의존해요. 기록이 없거나 형식이 바뀌면 메뉴에 **Codex 기록 대기 중**이 표시돼요. 오래 멈춘 항목은 20분 뒤 제외하고, 새 활동이 기록되면 다시 감지해요.
- Chrome 연동 시 상태와 시각만 같은 맥의 파일에 기록돼요. 웹 탭 안에 두 번째 캐릭터가 생기지 않아요.

## 업데이트와 삭제

업데이트하려면 펫을 종료하고 새 저장소의 실행 파일을 다시 열어 주세요. 웹 연동도 쓴다면 등록 명령을 다시 실행하고 Chrome에서 확장을 새로고침하세요.

삭제하려면 펫을 종료하고 [웹 연결을 해제](chrome/README.md)한 뒤 아래 세 항목만 지우세요. 크기나 옷 설정도 이때 지워져요.

- `~/Applications/딥시크짱.app`
- `~/Library/Application Support/DeepSeekChan Codex`
- `~/Library/Caches/DeepSeekChan Codex`

## 개발과 출처

Node.js 24에서 `node --test codex/test/*.test.cjs`로 상태 선택을 검사할 수 있어요. `./Codex_실행.command --test`는 임시 프로필과 모의 SQLite 기록으로 실제 펫 창의 표시, 말풍선, 전환, 숨기기와 복귀를 확인한 뒤 종료해요. 웹 테스트는 [Chrome 안내](chrome/README.md)에 있어요.

[noire113-dev의 원본 플러그인](https://github.com/noire113-dev/deepseek-chan-plugin-for-dsh-with-KR)과 Kamiya_Ryoko의 Live2D 모델을 그대로 사용합니다. 이 포크가 추가한 부분은 맥 실행기, Codex 상태 연결, 선택형 Chrome 연동이에요. 코드에는 [MIT 라이선스](../LICENSE)가 적용되고 모델과 SDK에는 [원본 고지와 각 구성 요소의 약관](../NOTICE.md)이 적용됩니다. OpenAI와 DeepSeek의 공식 제품이 아닙니다.
