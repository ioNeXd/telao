# Telão no GitHub Pages

Compartilhe a tela com os amigos numa sala, direto do navegador (Chrome ou Edge no PC). Este pacote publica o Telão num endereço fixo com HTTPS, e seus amigos só abrem o link.

## Publicar (uns 5 minutos)

1. No GitHub, crie um repositório **público** (por exemplo `telao`).
2. Em **Add file > Upload files**, arraste **todos** os arquivos desta pasta, incluindo as pastas `.github` e `tests`. Se o navegador não aceitar a pasta oculta `.github`, use **Add file > Create new file**, digite o nome `.github/workflows/pages.yml` e cole o conteúdo do arquivo de mesmo nome. Depois clique em **Commit changes**.
3. Em **Settings > Pages**, em *Build and deployment*, escolha **Source: GitHub Actions**.
4. Abra a aba **Actions** e espere o check verde da publicação (1 a 2 minutos). O endereço fica em **Settings > Pages**, algo como `https://SEU-USUARIO.github.io/telao/`.
5. Abra o endereço e crie a sala. Use **Copiar link** ou **QR** pra convidar.

Pra atualizar o app depois, troque o `index.html` no GitHub: ele republica sozinho. Se a aba Actions reclamar de versão de alguma ação (`actions/checkout`, `deploy-pages` etc.), troque o número pela mais recente.

## Sala fixa (link que nunca muda)

Na tela inicial, abra **Sala fixa**, escolha um nome (ex.: `zomboid`) e clique em **Entrar na sala fixa**. O link vira `https://SEU-USUARIO.github.io/telao/#s-zomboid` e serve sempre. Quem chegar primeiro abre a sala, os outros entram nela, e se o dono sair a sala continua com quem ficou. Defina uma **Senha da sala** (campo acima) se quiser que só entre quem sabe.

## Pro FPS do jogo

- **Modo jogo** ligado (Ajustes) e **aceleração de hardware** ligada no Chrome (Configurações > Sistema).
- **Fluidez** separada da resolução: escolha 30 ou 60 fps independente do nível. Em jogo pesado, 1080p30 costuma ser mais estável que 1080p60.
- Com mais de 2 amigos, os outros recebem **através de um amigo** que já está assistindo, então seu PC codifica o vídeo poucas vezes (Ajustes: *Amigos que recebem direto de mim*).
- Se a captura sair preta, o app avisa: costuma ser jogo em tela cheia exclusiva. Ponha o jogo em "janela sem bordas".

## Som de um app só, sem a voz do Discord

Três caminhos, do mais simples ao mais garantido:

1. **Janela de um app**: versões recentes do Chrome no Windows podem entregar só o som daquela janela. Depende da versão; se não vier, o app avisa.
2. **Tela inteira** + Discord em outra saída de som (Windows: Configurações > Sistema > Som > Mixer de volume). O Telão captura só a saída padrão.
3. **Câmera virtual do OBS** (o mais garantido): o OBS captura o jogo e o som **só daquele app** e o Telão pega isso como câmera e microfone.
   - No OBS 28 ou mais novo, adicione **Captura de jogo** (vídeo) e **Captura de áudio de aplicativo** (escolhendo o jogo).
   - Instale um cabo de áudio virtual (por exemplo VB-Cable). No OBS, em *Configurações > Áudio > Avançado*, ponha o *Dispositivo de monitoramento* em **CABLE Input**, e em *Propriedades avançadas de áudio* marque a fonte do jogo como **Apenas monitoramento**.
   - Clique em **Iniciar câmera virtual**.
   - No Telão, em *Compartilhar*, escolha **Câmera virtual do OBS**, vídeo **OBS Virtual Camera**, áudio **CABLE Output**.
   - Os nomes variam um pouco com a versão do OBS. O botão **?** ao lado do áudio, dentro da sala, repete esse passo a passo.

## Conexão com amigos em rede difícil

Peça pro amigo clicar em **Testar minha conexão** na tela inicial: o resultado diz se o problema é a rede dele. Dentro da sala, **Ajustes > Copiar relatório** gera um texto pra colar no Discord. Pra melhorar de vez, preencha o servidor de relé (TURN) no `config.js` (contas gratuitas de Metered ou Cloudflare servem).

## O que o publicador faz

Baixa o PeerJS na publicação e deixa no mesmo endereço do site, então ninguém depende de servidor de download de terceiros. Deixa o Telão instalável como app (menu do Chrome > *Instalar Telão*) e abrindo do cache até sem internet depois da primeira visita.

## Testes automáticos

A pasta `tests` tem testes que abrem o app no Chromium com um servidor de salas de mentira. No GitHub eles rodam sozinhos a cada alteração (aba Actions, fluxo *Testes*). No seu PC: instale o Node.js e rode `npm install`, `npx playwright install chromium` e `npm test`.

## Limites

- O vídeo vai direto entre os navegadores (sem servidor de vídeo). Muita gente assistindo pesa no PC de quem transmite, por isso a retransmissão por amigos.
- Os servidores de sala e de conexão gratuitos são compartilhados e podem oscilar.
- Salas ficam limitadas a 12 pessoas.
