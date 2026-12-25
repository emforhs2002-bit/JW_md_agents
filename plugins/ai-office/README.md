# AI 오피스

Claude Code가 대장이 되어 GPT, Muse, Gemini, 피클에게 일을 나눠 주고, 서로 검토하게 한 뒤 결과를 반영합니다. 블로그, 인스타그램, 페이스북 콘텐츠를 만들고, 수익화 방법을 공부해 회사 지식으로 쌓고, 개발도 합니다. 직원들이 일하는 모습을 브라우저와 Claude Code 화면에서 볼 수 있습니다.

![브라우저 사무실. 마케팅실과 자료실에서 직원들이 일하고 오른쪽에 대화와 지시창이 있다](docs/office.png)

예시 데이터를 넣은 화면입니다.

## 준비

- Claude Code 최신 버전, Node.js 18 이상, git
- 쓰고 싶은 AI의 CLI와 구독 로그인. **API 키는 필요 없습니다.** 없는 AI의 일은 Claude가 대신합니다.

| AI | 설치 | 로그인 |
|---|---|---|
| GPT | `npm install -g @openai/codex` | `codex login` (ChatGPT 계정) |
| Muse | `curl -fsSL https://dev.meta.ai/install.sh \| bash` | `muse login` |
| 피클 | `npm install -g opencode-ai` | 필요 없음 (무료 모델 Big Pickle) |
| Gemini | `curl -fsSL https://antigravity.google/cli/install.sh \| bash` | `agy login` |

Windows 설치 명령은 [Muse](https://dev.meta.ai/docs/muse-code)와 [Antigravity](https://antigravity.google/docs/cli/) 안내에 있습니다.

## 설치

처음이면 [PC에 설치하기](docs/PC-SETUP.md)의 한 문장을 Claude Code에 붙여 넣는 방법이 가장 쉽습니다. 직접 하려면 아래를 따르세요.

터미널에서 Claude Code를 켜고 입력합니다.

```
/plugin marketplace add emforhs2002-bit/JW_md_agents
/plugin install ai-office@jw-md-agents
```

Claude Code를 새로 켠 뒤, 일할 프로젝트 폴더에서 한 번만 설정합니다. 로그인 상태를 확인하고 규칙 파일을 만듭니다.

```
/ai-office:setup
```

## 마케팅 회사 만들기

```bash
node ~/.ai-office/office.mjs company 내회사
```

만들어진 폴더에서 Claude Code를 켜고 "회사 정보 빈칸을 물어보면서 채워 줘"라고 하면 준비가 끝납니다. 그다음에는 이렇게 시킵니다.

- "하루 1시간, 한 달 5만원으로 할 수 있는 AI 수익화 방법 공부해서 정리해 줘"
- "공부한 것 중에 하나 골라서 블로그 글 써 줘"
- "그 글로 인스타 카드랑 페이스북 글 만들어 줘"

| 폴더 | 내용 |
|---|---|
| `회사` | 계정, 독자, 말투, 목표 |
| `지식` | 공부하고 검토를 마친 노트. 직원들이 다음 일을 할 때 읽음 |
| `콘텐츠` | 블로그, 인스타, 페이스북 완성본 |
| `성과` | 대표가 알려 준 숫자 |

게시는 대표가 직접 합니다. 직원들은 계정에 접속하지 않습니다.

직원 모습은 ChatGPT나 Gemini로 만든 그림으로 바꿀 수 있습니다. [캐릭터 만들기](docs/CHARACTERS.md)를 보세요.

## 쓰기

| 하고 싶은 일 | 방법 |
|---|---|
| 사무실 열기 | `/office` |
| 브라우저 사무실 열기 | `/office 화면` |
| 일 시키기 | 브라우저 지시창, Claude Code의 패널이나 입력창 어디에나 |
| 특정 직원에게 시키기 | 브라우저에서 직원을 누르고 지시 |
| 닫기 | `/office 퇴근` |

지시를 받으려면 그 프로젝트에서 Claude Code가 켜져 있고 `/office`를 한 번 입력한 상태여야 합니다. 꺼져 있을 때 보낸 지시는 접수함에 남아 있다가 다시 열면 시작합니다.

승인 창을 줄이려면 `claude --permission-mode auto`로 켭니다.

## 터미널 명령

```bash
node ~/.ai-office/office.mjs doctor    # AI별 설치와 로그인 확인
node ~/.ai-office/office.mjs status    # 누가 무엇을 하는지
node ~/.ai-office/office.mjs stats     # AI별 실적
```

## 알아 둘 것

- 직원은 원본이 아니라 복사본에서 일합니다. 리뷰를 통과한 변경만 원본에 들어가고, 일감 단위로 되돌릴 수 있습니다.
- `.env`, 키 파일, `.gitignore`에 적힌 파일은 다른 AI에게 넘기지 않습니다. 코드에 직접 적어 둔 비밀값은 걸러 내지 못합니다.
- 피클(Big Pickle)은 입력이 모델 개선에 쓰일 수 있어 지정한 파일만 받습니다.
- 일마다 각 구독의 사용량이 줄어듭니다.
- 기록은 `~/.ai-office`에만 저장됩니다.

구조와 다음 단계(단톡방)는 [설계서](docs/DESIGN.md)에 있습니다.

## 개발

```bash
node --test test/office.test.mjs
claude plugin test .
claude plugin validate .
```
