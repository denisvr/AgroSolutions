@echo off
rem Liga o sistema inteiro e abre o navegador. Os dados ficam no volume do banco.
chcp 65001 >nul
title AgroSolutions
cd /d "%~dp0"

docker info >nul 2>&1
if errorlevel 1 (
  echo Abrindo o Docker Desktop...
  docker desktop start
  if errorlevel 1 goto failed
)

echo Ligando o AgroSolutions. Na primeira vez, demora alguns minutos.
docker compose up --detach %*
if errorlevel 1 goto failed

echo Esperando as APIs...
for %%u in (5268/health/ready 5266/health/ready 5036/health/ready 4200/) do (
  curl --silent --fail --output nul --retry 60 --retry-delay 1 --retry-all-errors --max-time 5 http://localhost:%%u
  if errorlevel 1 goto failed
)

start "" http://localhost:4200
exit /b 0

:failed
echo.
echo Não foi possível ligar. Veja a mensagem acima; se ela não ajudar, veja: docker compose logs
pause
exit /b 1
