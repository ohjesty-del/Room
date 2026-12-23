# 지금 대화의 컨텍스트 사용량을 알려 줘요.
#  - 그냥 실행: python3 context_check.py
#  - 자동 실행(hook): .claude/settings.json 이 --hook 을 붙여 실행. 70만을 넘었을 때만 Claude에게 알려요.
# 대화 기록 파일의 마지막 사용량(입력+캐시+출력 토큰)을 읽어요. 화면의 숫자와 조금 다를 수 있어요.
import glob, json, os, sys, tempfile

LIMIT = 700000  # 사용자 기준: 70만 토큰 = 70%


def usage(path):
    """기록 파일 끝부분에서 마지막 사용량 토큰 수 (못 읽으면 0)"""
    with open(path, "rb") as f:
        f.seek(0, 2)
        f.seek(max(0, f.tell() - 4000000))  # 파일이 커도 끝 4MB만 읽음
        lines = f.read().decode("utf-8", "ignore").splitlines()
    for line in reversed(lines):
        try:
            d = json.loads(line)
            u = d["message"]["usage"]
            if d.get("isSidechain"):
                continue
            total = sum(u.get(k) or 0 for k in ("input_tokens", "cache_creation_input_tokens",
                                                "cache_read_input_tokens", "output_tokens"))
            if total:
                return total
        except (ValueError, KeyError, TypeError, AttributeError):
            continue
    return 0


def hook():
    data = json.load(sys.stdin)
    n = usage(data["transcript_path"])
    mark = os.path.join(tempfile.gettempdir(), "context70-" + str(data.get("session_id", "x")))
    if n < LIMIT:
        if os.path.exists(mark):
            os.remove(mark)  # 요약되어 줄었으면 다음에 다시 알림
        return
    event = data.get("hook_event_name", "UserPromptSubmit")
    if event == "PostToolUse" and os.path.exists(mark):
        return  # 작업 중에는 한 번만
    open(mark, "w").close()
    text = ("컨텍스트 %.1f만 토큰 (기준 %.0f만 = 70%%). 사용자 요청: 하던 작업만 마무리한 뒤 작업내역.md를 "
            "정리·커밋·푸시하고, 새 작업은 시작하기 전에 사용자에게 알려 주세요." % (n / 10000, LIMIT / 10000))
    print(json.dumps({"systemMessage": "컨텍스트 %.1f만 토큰: 70%% 기준을 넘었어요" % (n / 10000),
                      "hookSpecificOutput": {"hookEventName": event, "additionalContext": text}}))


if "--hook" in sys.argv:
    try:
        hook()
    except Exception:
        pass  # 확인에 실패해도 작업은 막지 않음
else:
    files = glob.glob(os.path.expanduser("~/.claude/projects/*/*.jsonl"))
    n = usage(max(files, key=os.path.getmtime)) if files else 0
    if not n:
        print("컨텍스트 사용량을 읽지 못했어요 (화면의 컨텍스트 패널로 확인).")
    else:
        print("컨텍스트 %.1f만 토큰 (기준 %.0f만)%s" % (n / 10000, LIMIT / 10000,
              " → 기준 넘음: 하던 작업 마무리 후 작업내역.md 정리·저장" if n >= LIMIT else ""))
