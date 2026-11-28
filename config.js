/* Configurações opcionais do Telão. Edite este arquivo, não o index.html.

   1) Servidor de relé (TURN) próprio: melhora muito a conexão com amigos em redes restritas (CGNAT, firewall).
      Crie uma conta gratuita num serviço de TURN (por exemplo Metered ou Cloudflare), copie os dados e preencha:

      window.TELAO_TURN = [
        { urls: ['turn:SEU-SERVIDOR:443?transport=tcp', 'turns:SEU-SERVIDOR:443?transport=tcp'], username: 'USUARIO', credential: 'SENHA' }
      ];

   2) Servidor de salas próprio (PeerJS Server), se um dia quiser sair do servidor gratuito:

      window.TELAO_PEER_OPTS = { host: 'seu-servidor.exemplo.com', port: 443, path: '/', secure: true };
*/
window.TELAO_TURN = [];
