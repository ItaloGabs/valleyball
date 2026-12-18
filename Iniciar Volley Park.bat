@echo off
rem Volley Park no Windows: de dois cliques neste arquivo. Instala o que faltar,
rem sobe o jogo e abre a TV no navegador deste PC. A TV da sala pode abrir o
rem endereco "TV em outro aparelho" que aparece nesta janela.
rem Para parar, feche esta janela ou aperte Ctrl+C.
setlocal
chcp 65001 >nul
title Volley Park
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto :sem_node
node -e "process.exit(parseInt(process.versions.node) < 20 ? 1 : 0)"
if errorlevel 1 goto :node_velho

if exist node_modules goto :iniciar
echo Instalando as dependências (só na primeira vez)...
call npm install
if errorlevel 1 goto :falha_install

:iniciar
if not defined PORT set PORT=4173
rem abre a TV neste PC assim que o servidor responder
start "" /b powershell -NoProfile -ExecutionPolicy Bypass -Command "$u='http://localhost:%PORT%'; for($i=0;$i -lt 60;$i++){ try { Invoke-WebRequest -UseBasicParsing $u -TimeoutSec 1 | Out-Null; Start-Process $u; break } catch { Start-Sleep -Milliseconds 500 } }"
echo.
echo Se o Firewall do Windows perguntar sobre o Node.js, marque "Redes privadas" e clique em
echo "Permitir acesso" (sem isso a TV e os celulares não conectam).
call npm start -- %*
if errorlevel 1 pause
exit /b

:sem_node
echo O Node.js não está instalado.
echo Baixe a versão LTS em https://nodejs.org, instale e abra este arquivo de novo.
pause
exit /b 1

:node_velho
echo O Volley Park precisa do Node.js 20 ou mais novo.
node -v
echo Atualize em https://nodejs.org e abra este arquivo de novo.
pause
exit /b 1

:falha_install
echo Falhou o npm install (precisa de internet nesta etapa).
pause
exit /b 1
