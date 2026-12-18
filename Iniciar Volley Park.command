#!/bin/bash
# Volley Park no macOS: dê dois cliques neste arquivo (na primeira vez, clique com
# o botão direito → Abrir). Instala o que faltar, sobe o jogo e abre a TV no navegador.
# Para parar, feche esta janela ou aperte Ctrl+C.

cd "$(dirname "$0")" || exit 1

# o Terminal aberto por dois cliques nem sempre carrega o PATH do Homebrew/nvm
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$PATH"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1

pause() { echo; read -n 1 -s -r -p "Aperte qualquer tecla para fechar."; echo; }

if ! command -v node >/dev/null 2>&1; then
  echo "O Node.js não está instalado."
  echo "Baixe a versão LTS em https://nodejs.org (ou: brew install node) e abra este arquivo de novo."
  pause; exit 1
fi
major=$(node -p 'process.versions.node.split(".")[0]')
if [ "$major" -lt 20 ]; then
  echo "O Volley Park precisa do Node.js 20 ou mais novo (este Mac tem $(node -v))."
  echo "Atualize em https://nodejs.org (ou: brew upgrade node)."
  pause; exit 1
fi

if [ ! -d node_modules ]; then
  echo "Instalando as dependências (só na primeira vez)..."
  npm install || { echo "Falhou o npm install (precisa de internet nesta etapa)."; pause; exit 1; }
fi

# abre a TV no navegador assim que o servidor responder (na porta escolhida com --port=)
port=4173
for arg in "$@"; do case "$arg" in --port=*) port="${arg#--port=}" ;; esac; done
( for _ in $(seq 1 60); do
    if curl -s -o /dev/null "http://localhost:$port/"; then open "http://localhost:$port"; break; fi
    sleep 0.5
  done ) &

echo "Se o macOS perguntar se o \"node\" pode aceitar conexões de entrada, clique em Permitir"
echo "(sem isso os celulares não conectam)."
npm start "$@"
status=$?
[ $status -ne 0 ] && [ $status -ne 130 ] && pause
exit $status
