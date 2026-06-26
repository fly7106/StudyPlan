@echo off
chcp 65001 >nul
echo ========================================
echo   StudyPlan GitHub 发布脚本
echo ========================================
echo.

REM 检查 git
where git >nul 2>&1
if %errorlevel% neq 0 (
    echo [错误] 未安装 git，请先安装 Git: https://git-scm.com/download/win
    pause
    exit /b 1
)
echo [OK] Git 已安装

REM 检查 gh CLI
where gh >nul 2>&1
if %errorlevel% neq 0 (
    echo [提示] 未安装 GitHub CLI，将使用 git 命令方式发布
    echo [提示] 建议安装 gh: winget install GitHub.cli
    echo.
    goto :use_git
)

REM 使用 gh CLI 方式
echo [OK] GitHub CLI 已安装
echo.
echo 请在弹出的浏览器中登录你的 GitHub 账号（fly7106）
gh auth login
if %errorlevel% neq 0 (
    echo [错误] GitHub 登录失败
    pause
    exit /b 1
)
echo [OK] GitHub 登录成功

echo.
echo [Step 1] 初始化 Git 仓库...
git init
git add .
git commit -m "StudyPlan - 学习计划管理系统"

echo.
echo [Step 2] 创建 GitHub 仓库...
gh repo create StudyPlan --public --source=. --remote=origin --push
if %errorlevel% equ 0 (
    echo.
    echo ========================================
    echo   发布成功！
    echo   仓库地址: https://github.com/fly7106/StudyPlan
    echo ========================================
) else (
    echo [提示] 仓库可能已存在，尝试推送...
    git remote add origin https://github.com/fly7106/StudyPlan.git 2>nul
    git push -u origin main
)
pause
exit /b 0

:use_git
REM 使用 git 命令方式（需要手动配置认证）
echo.
echo [Step 1] 初始化 Git 仓库...
cd /d "%~dp0"
git init
git add .
git commit -m "StudyPlan - 学习计划管理系统"

echo.
echo [Step 2] 创建 GitHub 仓库...
echo 请手动在浏览器中创建仓库: https://github.com/new
echo 仓库名: StudyPlan
echo 可见性: Public
echo 不要勾选 README、.gitignore、license
echo.
echo 创建完成后，运行以下命令：
echo   git remote add origin https://github.com/fly7106/StudyPlan.git
echo   git push -u origin main
echo.
echo 如果提示认证，请运行: gh auth login
echo 或者使用 Personal Access Token 方式。
pause
