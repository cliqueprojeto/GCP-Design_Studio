# Desenvolvimento do GCP Design Studio

## Visão geral

| Parte | Pasta | O que faz |
|---|---|---|
| Motor de design | `src/engine` | Editor, exportação, modelos, imagens e apresentação. Copiado da versão Web por `npm run sync:engine` |
| Janela | `src/app` | Menu, Conteúdos, Configurações, Conectar o Claude, Sobre, Apoie, temas e idiomas |
| Processo principal | `src/main` | Banco, arquivos, inteligência artificial, conector, atualizações e cópia de segurança |
| Ponte | `src/shared/bridge.ts` | Lista fechada dos canais entre a janela e o processo principal |

A janela não tem acesso ao Node.js. Ela abre em `gcpds://app/`, com política de segurança de conteúdo, e só conversa pelos canais da ponte, que conferem a origem do pedido.

## Regra do motor

**Nunca edite à mão `src/engine/components`.** A próxima sincronização apagaria a mudança. Ajustes locais ficam em `scripts/sync-engine.mjs`:

- `PATCHES`: trechos de código que mudam no computador, com o motivo.
- `WORDS`: textos que falavam de equipe, instituição ou navegador.
- `AHEAD`: recursos que nasceram no computador e ainda não existem na Web (`scripts/motor/narracao-e-transicoes.patch`). O pacote é aplicado antes dos demais ajustes e deixa de ser usado, sozinho, quando a Web receber os mesmos arquivos. As falas ficam em `canvas/speech.ts` e `canvas/VoicePanel.tsx`; as transições, em `canvas/Transitions.tsx`.

Se um trecho mudar na origem, o comando para e diz qual. `src/engine/shims` imita as funções de banco que o motor usa, gravando no banco local.

As telas próprias do computador que o motor usa ficam em `src/app/editor`: janela de links, janela Trazer conteúdo (no lugar da `AddContentDialog` da Web), leitura de Word, Excel e texto (`files.ts`), capa dos vídeos e gravações guardadas.

## Dados

- Pasta de dados do sistema (`~/Library/Application Support/GCP Design Studio` no macOS): banco SQLite, mídias e configurações.
- `.gcpdesign`: um zip com a apresentação e as mídias dela.
- As chaves de inteligência artificial são cifradas com o cofre do sistema ou, sem ele, com uma chave local.

## Inteligência artificial

`src/main/ai.ts` recebe o pedido no formato do motor e entrega ao provedor escolhido. Gemini e Claude têm adaptador próprio; os demais usam o formato compatível com a OpenAI. Ollama e LM Studio rodam no computador.

## Conector

`src/main/connector.ts` liga um servidor MCP em `127.0.0.1` (porta 47831), com senha e conferência de `Host` e `Origin`. O Claude fala com ele pela ponte `ponte.cjs` (`mcp/stdio.ts`). Ela responde sozinha à conexão e à lista de ferramentas, guardada em `ferramentas.json`, e só abre o aplicativo quando uma ferramenta é usada. Se outro programa estiver na porta, ela percebe pela senha recusada e abre o aplicativo, que escolhe outra porta. Nenhum pedido pode ficar sem resposta nem voltar com `id` nulo: o Claude esperaria dois minutos e desistiria do conector.

`src/main/extension.ts` gera a extensão `.mcpb`, com nome e ícone, e o aplicativo a abre no Claude, que pede um clique em Instalar. A instalação é percebida pela pasta `Claude Extensions`. O registro em `claude_desktop_config.json` ficou como alternativa, sem ícone. As ferramentas estão em `src/main/mcp`. O registro no Claude Code é gravado direto em `~/.claude.json`, sem o comando `claude`.

## Links para arquivos

`src/main/links.ts` abre arquivos e pastas. Programas são sempre recusados, e um caminho que não foi escolhido neste computador só abre depois de perguntar, porque a apresentação pode ter vindo de outra pessoa.

## Idiomas

Os textos são escritos em português e traduzidos na tela por `src/app/i18n.ts`, com `src/app/locales/{en,es}.json`. `npm run i18n` acusa qualquer texto sem tradução.

## Testes

```bash
npm run typecheck
npm test                                # dados, IA com servidor falso, conector, atualização e instalador do Linux
npm run build && npm run test:app       # aplicativo aberto: basico, links, conteudo, gravacao, exportar, conector, midia, novidades, abas, falas, passagens, ia
npm run test:app -- basico "--app=release/teste.noindex/mac/GCP Design Studio.app/Contents/MacOS/GCP Design Studio"
npm run screenshots                     # gera docs/screenshots
```

Os testes usam pastas descartáveis e conferem, no fim, que a configuração do Claude deste computador não mudou. Eles abrem sem placa de vídeo; use `GCPDS_GPU=1` para ligá-la.

## Publicar uma versão

1. Suba a versão em `package.json` e rode `npm install`.
2. Descreva as novidades em `assets/novidades.json` (pt, en e es), `HISTORICO.md` e na tabela do `README.md`. Se um recurso mudou de nome ou saiu, corrija também a lista de recursos.
3. `npm run publicar` confere tudo sem enviar nada.
4. `npm run publicar -- --enviar` envia o código e pede ao GitHub os instaladores.

O fluxo `release.yml` gera e testa macOS Intel, macOS Apple Silicon, Windows, Linux e Arch. Além do aplicativo empacotado, ele instala e abre o instalador do Windows, o `.deb`, o `.rpm`, o tar.gz e o pacote do Arch. Só com todos os arquivos prontos ele publica a versão, com `atualizacao.json`, que avisa os aplicativos instalados.

| Sistema | Como a atualização é aplicada |
|---|---|
| macOS | Troca o aplicativo pelo `.zip` da versão nova; a anterior volta se algo falhar |
| Windows | Roda o instalador em silêncio e reabre. A versão portátil abre a página de download |
| Linux | AppImage se troca sozinho; `.deb`, `.rpm`, Arch e tar.gz pedem a senha de administrador |

## Autoria

Desenvolvido por Bruno Albertini | Gestão Cultural Pro.
