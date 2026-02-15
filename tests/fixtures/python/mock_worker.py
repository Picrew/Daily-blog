import json
import sys

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    req = json.loads(line)
    rid = req.get("id", "x")
    method = req.get("method")

    if method == "configure":
        resp = {"id": rid, "ok": True, "result": {"configured": True}}
    elif method in {"complete_text", "score_batch", "synthesize_batch", "generate_highlights", "rewrite_style"}:
        resp = {"id": rid, "ok": True, "result": {"text": "ok-from-mock"}}
    else:
        resp = {"id": rid, "ok": False, "error": {"code": "unknown", "message": "unknown method"}}

    sys.stdout.write(json.dumps(resp) + "\n")
    sys.stdout.flush()
