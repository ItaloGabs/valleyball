<div align="center">

# 🏐 Volley Park

### Vôlei 3D 2×2 na TV, com o celular como controle

Escaneie o QR, levante o braço, corte a bola. Sem app, sem cadastro, sem controle.

![Node.js](https://img.shields.io/badge/Node.js-20%2B-5FA04E?logo=nodedotjs&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-r187-000000?logo=threedotjs&logoColor=white)
![WebSocket](https://img.shields.io/badge/WebSocket-ws-2f86ff)
![Testes](https://img.shields.io/badge/testes-51%20passando-22c55e)
![Plataformas](https://img.shields.io/badge/roda%20em-macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-8b5cf6)

[Começar](#-começar-em-1-minuto) · [Como jogar](#-como-jogar) · [Recursos](#-recursos) · [Arquitetura](#-arquitetura) · [Problemas comuns](#-problemas-comuns)

<br>

<img src="docs/media/gameplay.gif" alt="Partida no Átrio: tela VS, saque, rally, ponto e replay" width="760">

</div>

---

## ✨ A ideia

O **Volley Park** é um jogo de vôlei 3D (Three.js) para uma tela grande, no estilo do vôlei do *Nintendo Switch Sports*, mas os controles são **os próprios celulares**: cada pessoa lê o QR Code da TV e entra na partida pelo navegador, como nos jogos da Netflix.

O acelerômetro e o giroscópio do celular viram o seu braço: **levantar** o celular faz a manchete, o levantamento ou o pulo, e **bater para baixo** faz o saque e a cortada.

|  |  |
| :---: | :---: |
| 📺 **Uma tela** | TV, notebook ou smart TV, qualquer coisa com navegador e WebGL 2 |
| 📱 **Até 4 celulares** | Times azul × rosa, 2×2; vaga sem celular vira CPU |
| 🎯 **Controle por movimento** | Sensores do celular, com toque como alternativa |
| 🎨 **Arte original** | Quadras, torcida e texturas geradas em código; nada de assets da Nintendo |

<table>
<tr>
<td width="62%"><img src="docs/media/equipes.jpg" alt="Tela de Equipes na TV, com QR Code e código da sala"></td>
<td width="19%"><img src="docs/media/celular-atleta.png" alt="Celular: monte seu atleta"></td>
<td width="19%"><img src="docs/media/celular-controle.png" alt="Celular: controle do anfitrião"></td>
</tr>
<tr>
<td align="center"><sub>📺 A TV mostra o QR e o código da sala</sub></td>
<td align="center"><sub>📱 Monte seu atleta</sub></td>
<td align="center"><sub>👑 O anfitrião vira o controle remoto</sub></td>
</tr>
</table>

---

## 🚀 Começar em 1 minuto

> **Requisito:** [Node.js](https://nodejs.org) 20 ou mais novo. Todos os aparelhos na **mesma rede Wi‑Fi**.

### Dois cliques

| Sistema | Arquivo |
| --- | --- |
| 🍎 macOS | `Iniciar Volley Park.command` |
| 🪟 Windows | `Iniciar Volley Park.bat` |

O iniciador confere o Node.js, roda o `npm install` na primeira vez, sobe o servidor e abre a TV no navegador. Para parar, feche a janela ou aperte <kbd>Ctrl</kbd>+<kbd>C</kbd>.

### Pelo terminal

```bash
npm install
npm start
```

O terminal mostra os endereços:

```
  TV neste computador ....... http://localhost:4173
  TV em outro aparelho ...... http://192.168.1.106:4173   (smart TV, notebook, tablet)
  Celulares (controle) ...... https://192-168-1-106.local-ip.sh:4443/phone   ou leia o QR na tela da TV
```

1. Abra o endereço da **TV** em qualquer aparelho da rede.
2. Leia o **QR** com o celular (ou abra o endereço dos celulares e digite o código de 4 letras).
3. Toque em **Pronto!** e jogue. 🏐

<details>
<summary><b>📜 Todos os scripts e opções</b></summary>

<br>

| Script | Para quê |
| --- | --- |
| `npm start` | Padrão: TV em HTTP (4173) e celulares em HTTPS (4443) com certificado válido via local-ip.sh (precisa de internet para baixar o certificado na primeira vez). |
| `npm run start:offline` | Sem internet ou se o roteador bloquear local-ip.sh: HTTPS com certificado próprio (no celular, toque em "Avançado → continuar"). |
| `npm run start:http` | Só HTTP: mais simples, mas o sensor de movimento fica desligado (joga pelo toque). |
| `npm run dev` | Igual ao `start`, reiniciando o servidor a cada mudança no código. |
| `npm test` | Roda a suíte de testes. |

Opções extras vão depois de `--` (ex.: `npm start -- --port=4180`):

| Opção | Variável de ambiente | O que faz |
| --- | --- | --- |
| `--ip=192.168.1.10` | `LAN_IP` | IP da rede usado no QR. O servidor escolhe sozinho e evita VPN/Docker/VMs; se o celular não conectar, o terminal lista as outras redes. |
| `--port=4173` | `PORT` | Porta da TV. |
| `--https-port=4443` | `HTTPS_PORT` | Porta dos celulares. |
| `--http` | `HTTPS=0` | Só HTTP. |
| `--offline` | `LOCAL_IP_SH=0` | Certificado próprio em vez do local-ip.sh. |
| — | `PUBLIC_URL` | Força o endereço que vai no QR. |

</details>

<details>
<summary><b>🍎 Detalhes do macOS</b></summary>

<br>

- **Primeira vez:** se o arquivo veio de outro computador (zip, pendrive, download), o macOS pode bloquear. Clique com o botão direito → **Abrir** → **Abrir**. Se ele perder a permissão de execução: `chmod +x "Iniciar Volley Park.command"`.
- **Firewall:** quando o macOS perguntar se o **node** pode aceitar conexões de entrada, clique em **Permitir**; sem isso os celulares não conectam (Ajustes do Sistema → Rede → Firewall → Opções, se precisar mudar depois).
- **Node.js:** instale a versão LTS em [nodejs.org](https://nodejs.org) ou `brew install node`. O iniciador encontra o Node do Homebrew, do nvm e do Volta.
- O IP escolhido é o do Wi‑Fi/cabo (`en0`/`en1`); VPN (`utun`), Compartilhamento de Internet, máquinas virtuais (`bridge100`…) e AirDrop ficam de fora.

</details>

<details>
<summary><b>🪟 Detalhes do Windows</b></summary>

<br>

- **Firewall:** na primeira vez o Windows pergunta se o Node.js pode se comunicar em rede: marque **Redes privadas** e clique em **Permitir acesso**. Se a rede estiver marcada como "Pública", mude para "Privada" (Configurações → Rede e Internet → propriedades da rede) ou permita também em redes públicas.
- O IP escolhido é o do "Wi‑Fi"/"Ethernet" (adaptadores do WSL, Hyper‑V, VirtualBox e VMware ficam de fora).

</details>

<details>
<summary><b>📺 Jogar na TV da sala, sem cabo</b></summary>

<br>

O PC só precisa rodar o servidor: a **TV** abre o endereço "TV em outro aparelho" (ex.: `http://192.168.1.106:4173`) no navegador dela e os celulares leem o QR que aparece na TV.

Precisa de um navegador com **WebGL 2**. Smart TVs mais novas (Samsung Tizen, LG webOS, Android/Google TV com Chrome) costumam funcionar, mas o processador da TV é bem mais fraco que o de um PC. Se ficar lento, use **Tela: Única** nas configurações (uma câmera em vez de tela dividida) ou espelhe o PC na TV (HDMI, Chromecast/"Transmitir guia", Miracast).

</details>

<details>
<summary><b>🔒 Por que HTTPS?</b></summary>

<br>

O navegador só libera o **sensor de movimento** do celular em HTTPS. Para o celular não mostrar aviso de "não confiável", o QR usa um endereço como `https://192-168-1-107.local-ip.sh:4443`: o serviço gratuito [local-ip.sh](https://local-ip.sh) faz esse nome apontar para o IP da sua rede e publica um certificado válido (Let's Encrypt) para `*.local-ip.sh`.

O servidor baixa e guarda esse certificado em `.cert/local-ip/` e renova quando falta pouco para vencer. Como a chave desse certificado é pública, use para jogar na rede local, não para dados sensíveis.

</details>

---

## 🎮 Como jogar

Segure o celular como um controle, olhando para a TV. Ele **vibra quando a bola vem para você** e de novo **no momento ideal**. O celular só aceita o golpe quando é a sua vez, então mexer à toa não atrapalha.

| Ação | 📱 Movimento (padrão) | 👆 Toque | ⌨️ Teclado (teste) |
| --- | --- | --- | --- |
| Manchete, levantamento, bloqueio, lançar o saque | levantar o celular | deslizar ↑ | <kbd>W</kbd> / <kbd>Espaço</kbd> (azul) · <kbd>↑</kbd> (rosa) |
| Sacar | levantar (lança a bola) e bater de cima para baixo (inclinar mira) | deslizar ↑ e ↓ | <kbd>W</kbd>, depois <kbd>S</kbd> |
| Cortar | levantar (o atleta pula) e bater para baixo no alto do pulo | deslizar ↑ (pula) e ↓ (corta) | <kbd>W</kbd>, depois <kbd>S</kbd> |
| Largada (cortada leve) | — | toque rápido | <kbd>E</kbd> · <kbd>Shift</kbd> direito |
| Mover o atleta | automático até a bola; stick ◄ ► ajusta para os lados | — | automático |
| Menus da TV | controle remoto do anfitrião (▲▼◄► OK Voltar) | — | setas / <kbd>Enter</kbd> / <kbd>Esc</kbd>, ou mouse |

> 💡 **Primeira vez?** Vá em **Menu principal → Tutorial**. Ele ensina manchete, levantamento, pulo e cortada, bloqueio e saque; cada movimento precisa de 3 acertos e a bola volta até você acertar.

**Pausa:** qualquer jogador pausa pelo celular (ou <kbd>Esc</kbd>/<kbd>P</kbd> na TV). Reiniciar e sair ficam com o anfitrião.

**Menu ☰ do celular:** editar atleta, trocar entre movimento e toque, entrar em outra sala (código ou QR) e sair da sala. A TV libera a vaga na hora (no meio do jogo, a CPU assume).

<details>
<summary><b>🧠 Detalhes do controle por movimento</b></summary>

<br>

- **Levantar** (manchete, levantamento, bloqueio, lançar o saque, pular na cortada) aceita movimentos curtos, como subir o braço que já está a meia altura: enquanto o jogo espera esse gesto o limite de força cai para 60%, e o giroscópio também conta.
- **Batida** (saque e cortada) vale de dois jeitos: o movimento inteiro para baixo ou uma batida curta no ar, com o braço ainda levantado. A freada natural do braço depois de levantar não conta como golpe.
- **Timing da cortada:** o alto do pulo (cerca de 0,45 s depois de levantar o celular) precisa coincidir com a chegada da bola. Fora de hora a cortada sai mais fraca, muito fora de hora erra, e batendo sem pular sai uma bola fraca por cima da rede.
- **Bloqueio:** o círculo e a vibração marcam o instante ideal, ~0,2 s antes da cortada rival.
- **"Próximo:"** mostra o boneco do movimento assim que se sabe a sua próxima jogada.
- **Sensibilidade** (baixa/média/alta) e o teste do sensor ficam no lobby do celular.
- **Deslocamento:** por padrão o atleta corre sozinho até a bola e o stick só ajusta para os lados. Nas Configurações há também "Stick livre" e "Automático".

Tempos medidos no vídeo de referência e usados no jogo: lançamento → batida do saque ~1 s, voo do saque ~1,6 s, passe da manchete ~2,2 s, levantamento ~1,5 s, cortada ~0,8–1,15 s.

**iPhone:** balançar o celular com texto digitado faz o iOS oferecer "Desfazer digitação". Por isso, ao tocar em "Pronto!", a página recarrega e volta direto para o lobby (mesma vaga, mesmo atleta). Se o aviso ainda aparecer: Ajustes › Acessibilidade › Toque › Agitar para Desfazer.

</details>

---

## 🌟 Recursos

<table>
<tr>
<td width="50%"><img src="docs/media/mapa-atrio.jpg" alt="Mapa Átrio"><p align="center"><b>Átrio</b></p></td>
<td width="50%"><img src="docs/media/mapa-praia.jpg" alt="Mapa Praia"><p align="center"><b>Praia</b></p></td>
</tr>
<tr>
<td><img src="docs/media/mapa-arena.jpg" alt="Mapa Arena noturna"><p align="center"><b>Arena noturna</b></p></td>
<td><img src="docs/media/mapa-inverno.jpg" alt="Mapa Inverno"><p align="center"><b>Inverno</b></p></td>
</tr>
</table>

<table>
<tr>
<td width="33%"><img src="docs/media/vs.jpg" alt="Tela VS da abertura"></td>
<td width="33%"><img src="docs/media/ponto.jpg" alt="Faixa de ponto com placar grande"></td>
<td width="33%"><img src="docs/media/replay.jpg" alt="Repetição em câmera lenta na Arena noturna"></td>
</tr>
<tr>
<td align="center"><sub>Abertura VS</sub></td>
<td align="center"><sub>Faixa de ponto</sub></td>
<td align="center"><sub>Replay em câmera lenta</sub></td>
</tr>
</table>

<table>
<tr>
<td valign="top" width="50%">

#### 🗺️ Quatro mapas
- **Átrio**: teto de vidro com faixas de sombra, janelões com a cidade, mezanino e murais
- **Praia** ao pôr do sol: areia, mar e coqueiros
- **Arena noturna**: arquibancada lotada, placas de LED, telão e fachos de luz
- **Inverno**: quadra de gelo, pinheiros, cabanas e neve caindo

</td>
<td valign="top" width="50%">

#### 📺 Tela de TV
- Tela dividida por jogador (lado a lado ou 2×2), câmera atrás do próprio atleta
- Câmera gira para a diagonal no levantamento e na cortada do seu time
- Placar com rosto e nome dos atletas, "Match Point", "Dentro/Fora"
- Indicador de onde a bola cai, alcance do pulo e velocidade em km/h

</td>
</tr>
<tr>
<td valign="top">

#### 🎬 Apresentação
- Abertura com passeio de câmera pela arena e tela **VS** dividida na diagonal
- Na tela VS cada celular já mexe o seu atleta (pular, cortar, comemorar)
- **Replay em câmera lenta** de cortadas, bloqueios e aces
- Tela de **Vitória!** com comemoração e estatísticas

</td>
<td valign="top">

#### 🧍 Atletas e times
- Modelos 3D (`anime.glb`, com esqueleto gerado ao carregar) ou bonecos procedurais
- Nome, cor do uniforme e visual de cada atleta da CPU, com prévia 3D
- Quem joga pelo celular edita o próprio atleta
- Bola com contorno para não sumir de vista

</td>
</tr>
<tr>
<td valign="top">

#### ⚙️ Partida
- Padrão até 5 pontos; opções de 7/11/15 e melhor de 3 sets
- CPU fácil, normal ou difícil
- Tela única e replays liga/desliga
- Sem barra de força: o timing muda a velocidade (na hora certa sai o **saque viagem**)

</td>
<td valign="top">

#### 🚀 Desempenho
- Uma malha com esqueleto por atleta
- Arena com poucas malhas (geometrias combinadas)
- Resolução dinâmica para TVs mais fracas
- Áudio sintetizado com WebAudio, sem arquivos de som

</td>
</tr>
</table>

---

## 🧩 Arquitetura

```mermaid
flowchart LR
    subgraph Celulares["📱 Celulares (até 4)"]
        P["phone.js<br/>motion.js"]
    end
    subgraph Servidor["🖥️ Servidor Node"]
        S["server.js<br/>HTTP + WebSocket<br/>salas · QR · latência"]
    end
    subgraph TV["📺 TV (navegador)"]
        SC["screen.js<br/>HUD · câmeras · replay"]
        SIM["sim.js<br/>física do rally · CPU"]
        G["game.js<br/>placar · sets · saque"]
        W["world.js · characters.js<br/>models.js · Three.js"]
    end
    P -- "gestos (HTTPS/WSS :4443)" --> S
    S -- "gestos + latência" --> SC
    SC -- "vibração · estado" --> S
    S --> P
    SC --> SIM --> G
    SC --> W
```

O servidor só **repassa mensagens**: toda a simulação roda no navegador da TV. Os gestos chegam com a latência medida de cada socket para a TV compensar.

| Arquivo | Papel |
| --- | --- |
| `server.js` | HTTP + WebSocket: cria salas, gera o QR, repassa mensagens entre TV e celulares e mede a latência de cada socket |
| `network.js` | Escolhe o IP da rede local para o QR, evitando VPN, Docker e VMs |
| `selfsigned.js` | Gera o certificado autoassinado em Node puro (sem openssl) |
| `public/game.js` | Regras puras: placar, sets, rodízio de saque, avaliação de timing |
| `public/sim.js` | Simulação do rally: bola balística, janelas de contato, posicionamento automático, bloqueio, CPU. Sem Three.js |
| `public/world.js` | Arenas 3D e texturas procedurais (quadra, rede, bola, cidade, murais, torcida) |
| `public/characters.js` | Atletas como `SkinnedMesh` geradas no código, com atlas próprio e animação por poses |
| `public/models.js` · `glb.js` | Carrega os `.glb` e gera esqueleto e pesos na hora |
| `public/geometry.js` | Junta várias geometrias em uma (menos draw calls) |
| `public/screen.js` | TV: HUD, câmeras por jogador, stick, repetição, vitória, eventos |
| `public/menu.js` | Menus em janelas e personalização dos times |
| `public/audio.js` | Efeitos sonoros sintetizados com WebAudio |
| `public/phone.js` | Interface do controle no celular |
| `public/motion.js` | Detecção dos golpes pelo acelerômetro e giroscópio (separa a gravidade, acha o pico, ignora a freada do braço) |

**Dependências de runtime:** só três — [`three`](https://threejs.org), [`ws`](https://github.com/websockets/ws) e [`qrcode`](https://github.com/soldair/node-qrcode). Sem bundler, sem build: o navegador carrega os módulos ES direto.

---

## 🧪 Testes

```bash
npm test
```

Usa o runner nativo do Node (`node --test`) e cobre:

- ✅ **Regras**: placar, sets, rodízio de saque
- ✅ **Simulação**: partida completa só com CPU, recepção humana perfeita, saque em duas etapas
- ✅ **Movimento**: detecção de levantar e bater
- ✅ **Servidor**: repasse TV↔celular, reconexão, sala cheia
- ✅ **Rede e certificados**: escolha do IP e geração do certificado

---

## 🛠️ Problemas comuns

| Sintoma | Solução |
| --- | --- |
| Celular não abre a página | Confira se está no mesmo Wi‑Fi e libere as portas **4173** e **4443** no firewall. |
| QR aponta para um IP estranho | Rode `npm start -- --ip=SEU_IP`; o terminal lista as redes disponíveis. |
| Sem internet / local-ip.sh bloqueado | `npm run start:offline` e, no celular, "Avançado → continuar". |
| Sensor de movimento não funciona | Precisa de HTTPS. Não use `start:http`, ou troque para controle por toque no menu ☰. |
| Jogo lento na smart TV | Configurações → **Tela: Única**, ou espelhe o PC na TV. |
| iPhone pergunta "Desfazer digitação" | Ajustes › Acessibilidade › Toque › desligue "Agitar para Desfazer". |

---

<div align="center">

Feito com 🏐, Three.js e muito braço levantado.

<sub>Inspirado no vôlei do Nintendo Switch Sports. Projeto independente, sem afiliação com a Nintendo e sem uso de assets ou marcas dela.</sub>

</div>
