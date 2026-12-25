# AI 오피스

Claude Code가 대장이 되어 GPT, Muse, Gemini, 피클에게 일을 나눠 주고, 서로 검토하게 한 뒤 원본에 반영합니다. 직원들이 일하는 모습을 브라우저와 Claude Code 화면에서 볼 수 있습니다.

![브라우저 사무실. 개발실과 검사실에서 직원들이 일하고 오른쪽에 대화와 지시창이 있다](docs/office.png)

## 준비

- Claude Code 최신 버전, Node.js 18 이상, git
- 쓰고 싶은 AI의 CLI와 구독 로그인. **API 키는 필요 없습니다.** 없는 AI의 일은 Claude가 대신합니다.

| AI | 설치 | 로그인 |
|---|---|---|
| GPT | `npm install -g @openai/codex` | `codex login` (ChatGPT 계정) |
| Muse | `curl -fsSL https://dev.meta.ai/install.sh \| bash` | `muse login` |
| 피클 | `npm install -g opencode-ai` | `opencode auth login` |
| Gemini | [Antigravity CLI](https://antigravity.google/docs/cli/) | `agy`를 한 번 실행 |

## 설치

터미널에서 Claude Code를 켜고 입력합니다.

```
/plugin marketplace add emforhs2002-bit/JW_md_agents
/plugin install ai-office@jw-md-agents
```

Claude Code를 새로 켠 뒤, 일할 프로젝트 폴더에서 한 번만 설정합니다. 로그인 상태를 확인하고 규칙 파일을 만듭니다.

```
/ai-office:setup
```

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
