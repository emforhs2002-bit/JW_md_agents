---
name: department
description: AI 오피스에 새 부서를 만들거나 없앤다. 부서의 직원, 맡을 AI, 지침, 검수 관문을 정해 사무실의 방과 단톡방까지 추가한다. "부서 추가해 줘", "디자인팀 만들어", "검수하는 부서", "직원 뽑아" 같은 요청에서 쓴다.
argument-hint: "[어떤 부서가 필요한지]"
allowed-tools: Bash(node ~/.ai-office/office.mjs *)
---

# 부서 만들기

요청: $ARGUMENTS

1. `node ~/.ai-office/office.mjs dept`로 지금 있는 부서와 바로 추가할 수 있는 부서를 봅니다. 준비된 부서로 되면 `dept add <부서>`로 끝냅니다.
2. 없으면 새로 만듭니다. 지금 직원으로 충분한 일이면 부서를 늘리지 말고 그렇게 말합니다.
3. 임시 폴더에 `department.json`과 직원마다 지침 MD를 씁니다.
   ```json
   {
     "id": "video",
     "name": "영상팀",
     "goal": "유튜브 쇼츠와 릴스를 기획하고 대본을 씁니다.",
     "employees": [
       { "id": "video-writer", "name": "대본 작가", "engine": "gpt", "mode": "write", "guide": "video-writer.md", "strength": "30초 쇼츠 대본" }
     ]
   }
   ```
   - `id`는 영어 소문자, 숫자, `-`. 이름은 14자까지. 직원은 1~4명.
   - `engine`: `gpt`, `muse`, `gemini`, `pickle`, `claude`, `cross`(작성자와 다른 AI). 피클은 넘긴 내용이 모델 개선에 쓰일 수 있어 비공개 자료를 다루는 자리에 앉히지 않습니다.
   - `mode`: 파일을 만들면 `write`, 조사나 검토면 `read`.
   - `gate`: 검수 직원에게만 적습니다. `["콘텐츠/"]`처럼 폴더를 적으면, 그 폴더의 파일은 이 직원의 검수를 통과해야 반영됩니다. `mode`는 `read`여야 합니다.
   - `refs`: 플러그인의 `vendor` 폴더에 있는 공개 지침을 참고시킬 때 적습니다. 예: `["marketingskills/short-form-video.md"]`
4. 지침 MD는 20줄 안에서, 그 직원의 행동을 실제로 바꾸는 규칙만 씁니다. "전문가답게" 같은 말, 근거 없는 목표 수치, 이미 회사 공통 규칙(`AGENTS.md`)에 있는 말은 쓰지 않습니다. 검수 직원이면 무엇이 통과이고 무엇이 수정 필요인지 적습니다. 대표가 말한 기준이 있으면 그대로 옮깁니다.
5. `node ~/.ai-office/office.mjs dept add <폴더>`로 추가합니다. 잘못된 곳이 있으면 아무것도 바뀌지 않고 이유가 나옵니다.
6. 새 직원에게 작은 일을 하나 시켜 확인하고, 부서 이름, 직원, 맡은 AI, 시키는 방법을 대표에게 알립니다.

없앨 때는 `dept remove <부서>`를 씁니다. 지침도 함께 지워지므로, 직접 고친 지침이면 먼저 대표에게 알립니다.
