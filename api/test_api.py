"""写入代理自测（用 Flask test client，不联网写 GitHub）"""
import json
import os
import sys
import tempfile

TMP = os.path.join(tempfile.gettempdir(), "li_api_test_config.json")
os.environ["LI_API_CONFIG"] = TMP

if os.path.exists(TMP):
    os.remove(TMP)

cfg = {
    "github": {"token": "fake_token_for_test", "owner": "dalihaif", "repo": "li",
               "branch": "main", "path": "data/family.json"},
    "admin": {"username": "", "salt": "", "password_hash": ""},
    "server": {"secret": "0" * 64, "session_hours": 12, "allowed_origins": ["*"]},
}
with open(TMP, "w", encoding="utf-8") as f:
    json.dump(cfg, f, ensure_ascii=False, indent=2)

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import app as api  # noqa: E402

client = api.app.test_client()
ok = True


def check(label, cond, extra=""):
    global ok
    print(("  ✅ " if cond else "  ❌ ") + label + (("  " + str(extra)) if extra else ""))
    if not cond:
        ok = False


print("=== 1. 状态接口 ===")
r = client.get("/api/status")
d = r.get_json()
check("HTTP 200", r.status_code == 200)
check("服务名正确", d.get("service") == "li-family-api")
check("未初始化管理员时 admin_configured=False", d.get("admin_configured") is False)
check("repo 读取正确", d.get("repo") == "dalihaif/li")

print("\n=== 2. 未初始化时登录应被拒 ===")
r = client.post("/api/login", json={"username": "laomo", "password": "x"})
check("返回 503", r.status_code == 503, r.get_json())

print("\n=== 3. 初始化管理员 ===")
api.init_admin("laomo", "Test@123456")
r = client.get("/api/status")
check("admin_configured 变 True", r.get_json().get("admin_configured") is True)

print("\n=== 4. 登录 ===")
r = client.post("/api/login", json={"username": "laomo", "password": "wrong"})
check("错误密码 → 401", r.status_code == 401, r.get_json().get("error"))
r = client.post("/api/login", json={"username": "nobody", "password": "Test@123456"})
check("错误账号 → 401", r.status_code == 401)
r = client.post("/api/login", json={"username": "laomo", "password": "Test@123456"})
d = r.get_json()
check("正确账密 → 200", r.status_code == 200, d)
token = d.get("token")
check("返回会话 token", bool(token))
check("返回用户名", d.get("username") == "laomo")

print("\n=== 5. 令牌校验 ===")
check("伪造 token 被拒", client.post("/api/save", json={"token": "x.y", "data": {"members": []}}).status_code == 401)
check("空 token 被拒", client.post("/api/save", json={"data": {"members": []}}).status_code == 401)
r = client.post("/api/save", json={"token": token, "data": {"members": []}})
check("真 token 通过鉴权（进入 GitHub 调用阶段）", r.status_code != 401, r.get_json().get("error", "")[:60])

print("\n=== 6. 数据格式校验 ===")
r = client.post("/api/save", json={"token": token, "data": {"foo": 1}})
check("缺 members → 400", r.status_code == 400, r.get_json().get("error"))

print("\n=== 7. 修改密码 ===")
r = client.post("/api/admin", json={"token": token, "old_password": "wrong",
                                    "new_password": "NewPass@2026"})
check("旧密码错误 → 401", r.status_code == 401)
r = client.post("/api/admin", json={"token": token, "old_password": "Test@123456",
                                    "new_username": "laomo2", "new_password": "NewPass@2026"})
check("改账号密码 → 200", r.status_code == 200, r.get_json())
r = client.post("/api/login", json={"username": "laomo2", "password": "NewPass@2026"})
check("新账密可登录", r.status_code == 200)
r = client.post("/api/login", json={"username": "laomo", "password": "Test@123456"})
check("旧账密已失效", r.status_code == 401)

print("\n=== 8. 弱密码拦截 ===")
r = client.post("/api/admin", json={"token": r.get_json() and client.post(
    "/api/login", json={"username": "laomo2", "password": "NewPass@2026"}).get_json().get("token"),
    "old_password": "NewPass@2026", "new_password": "123"})
check("少于6位 → 400", r.status_code == 400, r.get_json().get("error"))

print("\n=== 9. CORS ===")
r = client.get("/api/status", headers={"Origin": "http://192.168.1.160:5105"})
check("返回允许来源头", "Access-Control-Allow-Origin" in r.headers)

print("\n=== 10. 限流 ===")
codes = []
for _ in range(10):
    codes.append(client.post("/api/login", json={"username": "x", "password": "y"}).status_code)
check("连续失败后触发 429", 429 in codes, codes)

os.remove(TMP)
print("\n" + ("🎉 全部通过" if ok else "⚠️ 有用例失败"))
sys.exit(0 if ok else 1)
