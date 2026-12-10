@echo off
chcp 65001 >nul
echo ================================
echo   李氏家谱 - 本地静态服务器
echo ================================
echo.

cd /d "%~dp0"

where python >nul 2>nul
if %errorlevel%==0 (
  echo [启动] 使用 Python 内置 HTTP 服务器，端口 8080
  echo.
  echo   访问地址：
  echo   - 本机：http://localhost:8080
  echo   - 局域网：http://%COMPUTERNAME%:8080
  echo.
  echo   按 Ctrl+C 停止
  echo ================================
  echo.
  python -m http.server 8080
  goto :eof
)

where py >nul 2>nul
if %errorlevel%==0 (
  echo [启动] 使用 Python 内置 HTTP 服务器，端口 8080
  echo.
  py -m http.server 8080
  goto :eof
)

where npx >nul 2>nul
if %errorlevel%==0 (
  echo [启动] 使用 npx serve，端口 8080
  echo.
  npx --yes serve -l 8080 .
  goto :eof
)

echo [错误] 未找到 Python 或 Node.js。
echo.
echo 可选方案：
echo   1. 安装 Python 3 后重试
echo   2. 安装 Node.js 后重试
echo   3. 直接用浏览器打开 index.html（部分功能可能受限）
echo.
pause
