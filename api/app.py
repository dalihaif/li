"""
李氏家谱 - 写入代理（管理员后端）

作用
----
GitHub 仓库 dalihaif/li 是 public，GitHub Token 绝不能写进前端代码。
本服务部署在 NAS 上，服务端持有 Token，浏览器只与本服务通信：

    浏览器 ──POST /api/login  (账号+密码)──▶ 签发会话 token
           ──POST /api/save   (会话token+数据)──▶ 服务端用 Token 提交 GitHub

配置
----
配置文件默认在 /app/config.json（用 volume 挂载，不进镜像）：

    {
      "github": { "token": "ghp_xxx", "owner": "dalihaif", "repo": "li",
                  "branch": "main", "path": "data/family.json" },
      "admin":  { "username": "laomo", "salt": "…", "password_hash": "…" },
      "server": { "secret": "…", "session_hours": 12, "allowed_origins": ["*"] }
    }

首次初始化可用：
    docker exec li-family-api python app.py --init-admin <用户名> <密码>
或直接运行：python app.py --init-admin <用户名> <密码>（会写 config.json）
"""
import base64
import hashlib
import hmac
import json
import os
import secrets
import time
import sys
import urllib.error
import urllib.request
from functools import wraps

from flask import Flask, jsonify, request

app = Flask(__name__)

CONFIG_PATH = os.environ.get("LI_API_CONFIG", "/app/config.json")
GH_API = "https://api.github.com"

# 登录失败限流：同一 IP 连续失败过多则冷却
_login_fail = {}          # ip -> [失败时间戳列表]
MAX_LOGIN_FAIL = 8
LOCK_SECONDS = 300


# ==================== 配置读写 ====================

def load_config():
    try:
        with open(CONFIG_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        raise RuntimeError("配置文件不存在：%s" % CONFIG_PATH)


def save_config(cfg):
    """写回配置。config.json 通常是 bind mount，无法 os.replace，
    此时降级为「先写临时文件再原地覆盖」。"""
    tmp = CONFIG_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)
    try:
        os.replace(tmp, CONFIG_PATH)
    except OSError:
        # bind mount 场景：无法替换 inode，改为原地覆盖
        with open(tmp, "r", encoding="utf-8") as f:
            content = f.read()
        with open(CONFIG_PATH, "w", encoding="utf-8") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        try:
            os.remove(tmp)
        except OSError:
            pass


# ==================== 密码与会话 ====================

def hash_password(password, salt):
    """PBKDF2-HMAC-SHA256，26 万次迭代"""
    return hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), bytes.fromhex(salt), 260000
    ).hex()


def verify_password(password, salt, expected_hash):
    if not salt or not expected_hash:
        return False
    got = hash_password(password, salt)
    return hmac.compare_digest(got, expected_hash)


def make_token(username, cfg):
    """HMAC 签名的会话 token：base64(payload).base64(sig)"""
    hours = int(cfg.get("server", {}).get("session_hours", 12))
    payload = {
        "u": username,
        "exp": int(time.time()) + hours * 3600,
        "n": secrets.token_hex(8),
    }
    raw = base64.urlsafe_b64encode(
        json.dumps(payload, separators=(",", ":")).encode("utf-8")
    ).decode("ascii").rstrip("=")
    sig = hmac.new(
        cfg["server"]["secret"].encode("utf-8"), raw.encode("ascii"), hashlib.sha256
    ).hexdigest()
    return raw + "." + sig


def verify_token(token, cfg):
    if not token or "." not in token:
        return None
    raw, sig = token.rsplit(".", 1)
    expect = hmac.new(
        cfg["server"]["secret"].encode("utf-8"), raw.encode("ascii"), hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(sig, expect):
        return None
    try:
        padded = raw + "=" * (-len(raw) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
    except Exception:
        return None
    if payload.get("exp", 0) < time.time():
        return None
    return payload


def require_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        # CORS 预检请求不带 token，必须放行，否则浏览器报 "Failed to fetch"
        if request.method == "OPTIONS":
            return ("", 204)
        cfg = load_config()
        token = request.json.get("token") if request.is_json else None
        token = token or request.headers.get("X-Admin-Token")
        payload = verify_token(token, cfg)
        if not payload:
            return jsonify({"ok": False, "error": "未登录或会话已过期"}), 401
        return fn(cfg, payload, *args, **kwargs)
    return wrapper


# ==================== GitHub 读写 ====================

def gh_request(method, url, cfg, body=None):
    gh = cfg["github"]
    headers = {
        "Authorization": "token " + gh["token"],
        "Accept": "application/vnd.github+json",
        "User-Agent": "li-family-api",
    }
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        try:
            err = json.loads(raw)
        except Exception:
            err = {"message": raw[:200]}
        return e.code, err
    except Exception as e:
        return 0, {"message": str(e)}


def gh_file_url(cfg, ref=None):
    gh = cfg["github"]
    ref = ref or gh.get("branch", "main")
    return "%s/repos/%s/%s/contents/%s?ref=%s" % (
        GH_API, gh["owner"], gh["repo"], gh["path"], ref)


def gh_read(cfg):
    """读取当前文件（内容 + sha）"""
    status, data = gh_request("GET", gh_file_url(cfg), cfg)
    if status != 200:
        return None, data
    try:
        content = base64.b64decode(data["content"]).decode("utf-8")
    except Exception:
        content = base64.b64decode(data.get("content", "")).decode("utf-8", "replace")
    return {"content": content, "sha": data.get("sha")}, data


# ==================== 接口 ====================

@app.after_request
def add_cors(resp):
    cfg = load_config()
    origins = cfg.get("server", {}).get("allowed_origins", ["*"])
    origin = request.headers.get("Origin")
    if "*" in origins:
        resp.headers["Access-Control-Allow-Origin"] = "*"
    elif origin and (origin in origins or any(
            o.endswith(origin) or origin.endswith(o) for o in origins)):
        resp.headers["Access-Control-Allow-Origin"] = origin
        resp.headers["Vary"] = "Origin"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type, X-Admin-Token"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    resp.headers["Access-Control-Max-Age"] = "600"
    return resp


@app.route("/api/status", methods=["GET"])
def api_status():
    try:
        cfg = load_config()
        gh = cfg.get("github", {})
        adm = cfg.get("admin", {})
        return jsonify({
            "ok": True,
            "service": "li-family-api",
            "admin_configured": bool(adm.get("username") and adm.get("password_hash")),
            "github_configured": bool(gh.get("token") and gh.get("owner") and gh.get("repo")),
            "repo": "%s/%s" % (gh.get("owner", "?"), gh.get("repo", "?")),
            "path": gh.get("path", "data/family.json"),
        })
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500


@app.route("/api/login", methods=["POST", "OPTIONS"])
def api_login():
    if request.method == "OPTIONS":
        return ("", 204)
    ip = request.remote_addr or "unknown"
    now = time.time()
    fails = [t for t in _login_fail.get(ip, []) if now - t < LOCK_SECONDS]
    _login_fail[ip] = fails
    if len(fails) >= MAX_LOGIN_FAIL:
        return jsonify({"ok": False, "error": "登录失败次数过多，请 %d 分钟后再试"
                        % (LOCK_SECONDS // 60)}), 429

    try:
        cfg = load_config()
        body = request.get_json(silent=True) or {}
        username = (body.get("username") or "").strip()
        password = body.get("password") or ""
        adm = cfg.get("admin", {})

        if not adm.get("username") or not adm.get("password_hash"):
            return jsonify({"ok": False, "error": "尚未初始化管理员账号"}), 503

        if username != adm.get("username") or not verify_password(
                password, adm.get("salt", ""), adm.get("password_hash", "")):
            _login_fail[ip].append(now)
            return jsonify({"ok": False, "error": "账号或密码错误"}), 401

        _login_fail.pop(ip, None)
        token = make_token(username, cfg)
        return jsonify({
            "ok": True,
            "token": token,
            "username": username,
            "expires_in": int(cfg.get("server", {}).get("session_hours", 12)) * 3600,
        })
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500


@app.route("/api/save", methods=["POST", "OPTIONS"])
@require_auth
def api_save(cfg, payload):
    if request.method == "OPTIONS":
        return ("", 204)
    body = request.get_json(silent=True) or {}
    data = body.get("data")
    if not isinstance(data, dict) or "members" not in data:
        return jsonify({"ok": False, "error": "数据格式不正确"}), 400

    content = json.dumps(data, ensure_ascii=False, indent=2)

    # 先读当前 sha，再提交，保证不覆盖别人的并发修改
    current, err = gh_read(cfg)
    if current is None:
        return jsonify({"ok": False,
                        "error": "读取 GitHub 文件失败：%s" % err.get("message", err)}), 502

    payload_gh = {
        "message": body.get("message") or "更新族谱数据",
        "content": base64.b64encode(content.encode("utf-8")).decode("ascii"),
        "branch": cfg["github"].get("branch", "main"),
        "sha": current.get("sha"),
    }
    status, result = gh_request("PUT", gh_file_url(cfg), cfg, payload_gh)
    if status not in (200, 201):
        return jsonify({"ok": False,
                        "error": "GitHub 写入失败 %s：%s" % (status, result.get("message", result))}), 502

    return jsonify({
        "ok": True,
        "sha": (result.get("content") or {}).get("sha"),
        "url": (result.get("content") or {}).get("html_url"),
        "member_count": len(data.get("members", [])),
        "saved_by": payload.get("u"),
    })


@app.route("/api/data", methods=["GET"])
@require_auth
def api_data(cfg, payload):
    """取回 GitHub 上的最新数据（带 sha），便于客户端比对"""
    current, err = gh_read(cfg)
    if current is None:
        return jsonify({"ok": False,
                        "error": "读取失败：%s" % err.get("message", err)}), 502
    try:
        parsed = json.loads(current["content"])
    except Exception as e:
        return jsonify({"ok": False, "error": "解析失败：%s" % e}), 502
    return jsonify({"ok": True, "data": parsed, "sha": current.get("sha")})


@app.route("/api/admin", methods=["POST", "OPTIONS"])
@require_auth
def api_admin(cfg, payload):
    """修改管理员账号 / 密码（需提供旧密码）"""
    if request.method == "OPTIONS":
        return ("", 204)
    body = request.get_json(silent=True) or {}
    old_password = body.get("old_password") or ""
    adm = cfg.get("admin", {})

    if not verify_password(old_password, adm.get("salt", ""), adm.get("password_hash", "")):
        return jsonify({"ok": False, "error": "当前密码不正确"}), 401

    new_username = (body.get("new_username") or adm.get("username") or "").strip()
    new_password = body.get("new_password") or ""
    if not new_username:
        return jsonify({"ok": False, "error": "用户名不能为空"}), 400
    if new_password and len(new_password) < 6:
        return jsonify({"ok": False, "error": "新密码至少 6 位"}), 400

    salt = secrets.token_hex(16)
    adm["username"] = new_username
    adm["salt"] = salt
    if new_password:
        adm["password_hash"] = hash_password(new_password, salt)
    save_config(cfg)
    return jsonify({"ok": True, "username": new_username,
                    "password_changed": bool(new_password)})


@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"ok": True})


# ==================== 初始化管理员 ====================

def init_admin(username, password):
    cfg = load_config()
    cfg.setdefault("server", {})["secret"] = cfg.get("server", {}).get("secret") or secrets.token_hex(32)
    salt = secrets.token_hex(16)
    cfg.setdefault("admin", {})
    cfg["admin"]["username"] = username
    cfg["admin"]["salt"] = salt
    cfg["admin"]["password_hash"] = hash_password(password, salt)
    save_config(cfg)
    print("✅ 管理员已初始化：%s" % username)


if __name__ == "__main__":
    if len(sys.argv) >= 4 and sys.argv[1] == "--init-admin":
        init_admin(sys.argv[2], sys.argv[3])
    else:
        app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "5115")))
