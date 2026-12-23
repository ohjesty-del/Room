# 지금 대화의 컨텍스트 사용량을 알려 줘요 (Claude가 작업이 끝날 때 실행).
# 대화 기록 파일의 마지막 사용량(입력+캐시+출력 토큰)을 읽어요. 화면의 숫자와 조금 다를 수 있어요.
import glob, json, os

LIMIT = 700000  # 사용자 기준: 70만 토큰 = 70%

files = glob.glob(os.path.expanduser("~/.claude/projects/*/*.jsonl"))
last = 0
if files:
    with open(max(files, key=os.path.getmtime), encoding="utf-8") as f:
        for line in f:
            try:
                d = json.loads(line)
            except ValueError:
                continue
            u = (d.get("message") or {}).get("usage")
            if u and not d.get("isSidechain"):
                total = sum(u.get(k) or 0 for k in ("input_tokens", "cache_creation_input_tokens",
                                                    "cache_read_input_tokens", "output_tokens"))
                last = total or last
if not last:
    print("컨텍스트 사용량을 읽지 못했어요 (화면의 컨텍스트 패널로 확인).")
else:
    print("컨텍스트 %.1f만 토큰 (기준 %.0f만)%s" % (last / 10000, LIMIT / 10000,
          " → 기준 넘음: 하던 작업 마무리 후 작업내역.md 정리·저장" if last >= LIMIT else ""))
