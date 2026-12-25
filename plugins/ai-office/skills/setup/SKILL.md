---
name: setup
description: AI 오피스 첫 설정. GPT, Muse, Gemini, 피클 CLI의 설치와 구독 로그인을 확인하고, 프로젝트에 공통 규칙 파일(AGENTS.md, CLAUDE.md)을 만든다. "AI 오피스 설정", "사무실 세팅"을 요청할 때 쓴다.
disable-model-invocation: true
allowed-tools: Bash(node ~/.ai-office/office.mjs *)
---

# AI 오피스 첫 설정

1. `node ~/.ai-office/office.mjs doctor`를 실행해 AI별 상태를 봅니다.
2. 설치가 필요한 CLI는 doctor가 알려 준 명령으로 설치합니다. 셸 스크립트를 내려받아 실행하는 설치는 무엇을 실행하는지 먼저 알립니다.
3. 로그인은 대표가 직접 해야 합니다. 필요한 명령을 `! codex login`처럼 입력창에 붙여 넣을 수 있게 한 번에 모아 알려 줍니다. API 키는 요구하지 않습니다. 구독 로그인만 씁니다.
4. 무엇을 하는 폴더인지 확인합니다. 블로그, SNS, 수익화 공부를 하는 회사면 `node ~/.ai-office/office.mjs company <폴더>`로 회사 폴더를 만들고, `회사/브랜드.md`와 `회사/목표.md`의 빈칸을 물어보며 채운 뒤 6번으로 갑니다. 개발 프로젝트면 5번을 합니다. 프로젝트에 git 저장소가 없으면 만들어도 되는지 묻습니다. 되돌리기에 필요합니다.
5. 규칙 파일을 준비합니다.
   - `AGENTS.md`가 없으면 `${CLAUDE_PLUGIN_ROOT}/templates/AGENTS.md`를 바탕으로 만듭니다. 프로젝트를 실제로 읽고 빈칸을 채우며, 모르는 항목은 지웁니다.
   - `CLAUDE.md`가 없으면 `${CLAUDE_PLUGIN_ROOT}/templates/CLAUDE.md`를 복사합니다.
   - 이미 있으면 덮어쓰지 않습니다. `CLAUDE.md`에 `@AGENTS.md`가 없을 때만 한 줄 추가를 제안합니다.
6. 승인 창을 줄이고 싶은지 묻고, 원하면 `.claude/settings.local.json`의 `permissions.allow`에 `Bash(node ~/.ai-office/office.mjs *)`, `Skill(ai-office:work)`, `Skill(ai-office:marketing)`, `Skill(ai-office:department)`를 추가합니다. 기존 내용은 그대로 둡니다. 이 규칙은 사무실 명령만 허용하며, 원본 반영도 포함된다는 점을 알립니다. 그 밖의 읽기와 테스트 명령까지 덜 묻게 하려면 `claude --permission-mode auto`로 켜면 된다고 알려 줍니다.
7. `/office`로 사무실을 여는 방법을 알려 주고 끝냅니다.
