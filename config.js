/* Configurações opcionais do Telão. Edite este arquivo, não o index.html.

   1) Servidor de relé (TURN) próprio: melhora muito a conexão com amigos em redes restritas (CGNAT, firewall).
      Opções gratuitas populares:
      - Cloudflare Realtime TURN: 1.000 GB/mês grátis (divididos entre TURN e SFU), depois US$ 0,05/GB.
        ATENÇÃO: configure alerta de gasto na conta Cloudflare (a página de preços não garante parada automática
        ao fim da franquia). Evite subir credenciais estáticas em repositório público — prefira tokens temporários
        ou um config.js privado só no deploy.
      - Metered / ExpressTURN: franquia gratuita menor (ex.: 50 GB/mês).

      Exemplo de formato:
      window.TELAO_TURN = [
        { urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:5349?transport=tcp'], username: 'USUARIO', credential: 'SENHA' }
      ];

   2) Servidor de salas próprio (PeerJS Server), se um dia quiser sair do servidor gratuito:

      window.TELAO_PEER_OPTS = { host: 'seu-servidor.exemplo.com', port: 443, path: '/', secure: true };
*/
window.TELAO_TURN = [];
