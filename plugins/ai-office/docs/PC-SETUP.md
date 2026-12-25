# PC에 설치하기

이 파일은 PC의 Claude Code가 읽고 따라 하는 설치 순서입니다. Claude Code를 켜고 이렇게 입력하세요.

> https://github.com/emforhs2002-bit/JW_md_agents 저장소 claude/ai-office 브랜치의 plugins/ai-office/docs/PC-SETUP.md 를 읽고 그대로 설치해 줘.

## Claude가 할 일

사용자는 로그인만 직접 합니다. 나머지는 묻지 말고 진행합니다. API 키는 요구하지 않습니다.

1. Node.js 18 이상과 git이 있는지 확인하고, 없으면 운영체제에 맞게 설치합니다.
2. 홈 폴더에 저장소를 받습니다. 이미 있으면 최신으로 받습니다. 병합됐으면 기본 브랜치를 씁니다.
   `git clone -b claude/ai-office https://github.com/emforhs2002-bit/JW_md_agents`
3. 플러그인을 설치합니다. `jw-md-agents` 마켓플레이스가 이미 등록돼 있으면 받은 폴더로 바꿉니다.
   `claude plugin marketplace add <받은 폴더>` → `claude plugin install ai-office@jw-md-agents`
4. CLI 네 개를 설치합니다. 설치 명령은 [README](../README.md)의 표에 있습니다. 내려받은 설치 스크립트는 실행하기 전에 읽어 봅니다.
5. 로그인을 하나씩 안내합니다. 사용자가 터미널에 직접 입력해야 하는 명령은 하나씩 알려 주고, 끝나면 확인한 뒤 다음으로 갑니다.
   - `codex login`: ChatGPT 계정. 끝나면 `codex login status`에 ChatGPT로 나오는지 확인합니다. API 키로 나오면 `codex logout` 뒤 다시 합니다.
   - `muse login`: Muse를 구독한 Meta 계정. `muse usage`로 확인합니다.
   - `agy login`: Google 계정. `agy login --status`로 확인합니다.
   - 피클은 로그인이 필요 없습니다.
6. 진짜로 연결됐는지 확인합니다. 새 시험 폴더에서 `git init`을 하고 아래를 하나씩 실행합니다. `--no-fallback`이 있어야 Claude가 대신 답하지 않습니다.
   ```bash
   node <받은 폴더>/plugins/ai-office/scripts/office.mjs doctor
   node <받은 폴더>/plugins/ai-office/scripts/office.mjs run --as blog --no-fallback --brief "인사.md 파일에 한국어 인사 한 줄을 써 주세요."
   node <받은 폴더>/plugins/ai-office/scripts/office.mjs run --as sns --no-fallback --brief "인사2.md 파일에 한국어 인사 한 줄을 써 주세요."
   node <받은 폴더>/plugins/ai-office/scripts/office.mjs run --as money --no-fallback --brief "오늘 날짜와 한국어 인사 한 줄로 답해 주세요."
   node <받은 폴더>/plugins/ai-office/scripts/office.mjs run --as pickle-dev --no-fallback --files 인사3.md --brief "인사3.md 파일에 한국어 인사 한 줄을 써 주세요."
   ```
   `blog`는 GPT, `sns`는 Muse, `money`는 Gemini, `pickle-dev`는 피클입니다. `blog`, `sns`, `pickle-dev`는 '바뀐 파일'이 나와야 정상입니다.
7. 실패하면 출력에서 원인을 찾습니다. 실행 인자나 출력 형식이 달라진 것이면 `plugins/ai-office/lib/engines.mjs`를 고치고 `node --test test/office.test.mjs`로 확인합니다. 고친 내용은 사용자에게 알리고, 올릴지 묻습니다.
8. Claude가 직접 글을 다듬을 때 쓸 공개 스킬을 설치합니다. 한국어 번역투와 AI 티를 고치는 스킬이고 MIT 라이선스입니다. 다른 AI 직원에게 줄 요약본은 이미 들어 있습니다.
   `claude plugin marketplace add epoko77-ai/im-not-ai` → `claude plugin install humanize-korean@im-not-ai`
9. 회사 폴더를 만듭니다. 문장 검수부도 함께 추가됩니다. `node <받은 폴더>/plugins/ai-office/scripts/office.mjs company <홈 폴더>/내회사`
10. 회사 폴더의 `.claude/settings.local.json`에 아래 허용 규칙을 넣습니다.
   `Bash(node ~/.ai-office/office.mjs *)`, `Skill(ai-office:work)`, `Skill(ai-office:marketing)`, `Skill(ai-office:department)`
11. AI별 연결 결과를 표로 알리고, 다음 순서를 안내합니다.
    회사 폴더에서 `claude --permission-mode auto`로 켜기 → `/office 화면` → 단톡방에 "회사 정보 빈칸을 물어보면서 채워 줘"
