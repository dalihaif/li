"""
合并远端与本地的 data/family.json：
  - 成员等业务数据以本地（59人导入版）为准
  - 祭奠堂累计计数取两者较大值（计数器是累加的）
  - 访客日志取并集并按时间排序
"""
import json
import io
import sys
import subprocess

REMOTE_REF = sys.argv[1] if len(sys.argv) > 1 else "origin/main"


def load_ref(ref):
    raw = subprocess.check_output(
        ["git", "show", "%s:data/family.json" % ref], stderr=subprocess.STDOUT)
    return json.loads(raw.decode("utf-8"))


def load_local():
    return json.load(io.open("data/family.json", encoding="utf-8"))


remote = load_ref(REMOTE_REF)
local = load_local()


def settings_of(d):
    return {s["key"]: s for s in d.get("settings", []) if isinstance(s, dict) and "key" in s}


rset = settings_of(remote)
lset = settings_of(local)

merged_settings = []
changed = []

# effectsEnabled：任一为 false 则保持 false
eff = rset.get("effectsEnabled", {}).get("value")
effl = lset.get("effectsEnabled", {}).get("value")
if eff is False or effl is False:
    merged_settings.append({"key": "effectsEnabled", "value": False})
    changed.append("effectsEnabled → false")
else:
    merged_settings.append({"key": "effectsEnabled", "value": True})

# memorial_state：逐字段取较大值（累计计数不可回退）
rm = rset.get("memorial_state", {}).get("value") or {}
lm = lset.get("memorial_state", {}).get("value") or {}
keys = ["candleLit", "incenseLit", "wineLit", "offeringLit",
        "totalCandles", "totalIncense", "totalWine", "totalOfferings"]
state = {}
for k in keys:
    a, b = int(rm.get(k) or 0), int(lm.get(k) or 0)
    state[k] = max(a, b)
    if a != b:
        changed.append("memorial_state.%s：远端 %d → 取 %d" % (k, a, state[k]))
merged_settings.append({"key": "memorial_state", "value": state})

# memorial_visitor_logs：并集
rl = rset.get("memorial_visitor_logs", {}).get("value") or []
ll = lset.get("memorial_visitor_logs", {}).get("value") or []
seen = set()
logs = []
for e in sorted(rl + ll, key=lambda x: x.get("timestamp", "")):
    key = (e.get("visitorId"), e.get("action"), e.get("timestamp"))
    if key in seen:
        continue
    seen.add(key)
    logs.append(e)
if len(logs) != len(rl) or len(logs) != len(ll):
    changed.append("访客日志：远端 %d 条 / 本地 %d 条 → 合并 %d 条" % (len(rl), len(ll), len(logs)))
merged_settings.append({"key": "memorial_visitor_logs", "value": logs})

# 保留本地其它设置（如字辈诗）
for k, v in lset.items():
    if k not in ("effectsEnabled", "memorial_state", "memorial_visitor_logs"):
        merged_settings.append(v)

local["settings"] = merged_settings

with io.open("data/family.json", "w", encoding="utf-8", newline="\n") as f:
    f.write(json.dumps(local, ensure_ascii=False, indent=2))

print("✅ 已合并 data/family.json")
for c in changed:
    print("   ·", c)
print("   成员数:", len(local["members"]))
