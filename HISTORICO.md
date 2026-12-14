# Histórico de versões

Mais recente primeiro. PATCH a cada envio ao GitHub; MAJOR/MINOR só quando pedido.

## 0.1.28 — 2026-12-14

- Lista de produtos: marca "CRM" no produto cadastrado pelo CRM (proposta aceita) que ainda falta completar; a dica explica o que falta.
- Ao salvar o produto, a marca sai (crm_pre_cadastro = 0).

## 0.1.27 — 2026-12-14

- Assistente IA responde perguntas sobre os dados: consultas só de leitura (server/iaSql.ts), cada tabela já filtrada pelo grupo/filial da sessão e só as das telas que o perfil libera; listas aparecem em tabela no painel, com download em planilha.
- Busca na internet (ficha técnica, fabricante, NCM provável), quando ligada no grupo pelo BM-Master.
- Histórico de conversas do assistente por usuário (tabela ia_conversas, script D:/projetos/sqls/2026-12-14_ia_conversas.sql; sem a tabela, funciona sem histórico).
- Tabelas fiscais oficiais (NCM, CEST, cClassTrib, anexos): só o super atualiza.
- Dependência nova: node-sql-parser (npm install).
- Entrada (login e link do Master): o banco do login é procurado sempre a partir do banco padrão. A sessão antiga do navegador ("Manter Conectado" de um banco que não existe mais, como o bmerp_000000) não derruba mais a entrada com "Banco de dados indisponível".

## 0.1.26 — 2026-12-13

- Assistente IA (protótipo): botão no pé do menu abre um painel onde o usuário escreve o que quer fazer e a IA faz na tela, mostrando o cursor.
- Usa só a chave do grupo configurada no BM-Master (Grupos > Configurações > Assistente IA); sem chave ou desligado, o botão some e a rota recusa.
- Cadastrar, editar e salvar a IA faz sozinha; na exclusão para no diálogo de confirmação do sistema e quem confirma é o usuário.
- Painel minimiza enquanto a IA trabalha.
- Banco padrão do ERP passa a ser o bmerp_000001 (banco.ts e db.ts).

## 0.1.25 — 2026-12-10

- Login: "Manter Conectado" (sessão de 30 dias, até Sair), o último usuário já preenchido e a senha lembrada cifrada pelo servidor (o campo mostra só pontinhos; senha trocada pede de novo). Campos que o navegador reconhece para salvar a senha.
- Saiu o "Lembrar neste dispositivo" (guardava a senha só em base64).

## 0.1.24 — 2026-12-10

- Menu e acesso pelo perfil do BM-Master (perfis por grupo): o operador só vê e abre as opções do menu que o perfil libera; sem o módulo no perfil, não entra.

## 0.1.23 — 2026-12-10

- Entrada automática (`/api/entrar`): aceita `ir=/<tela>` e abre o módulo direto nela (cards de tela do organograma do Master); o antigo `ir=produtos` continua valendo.

## 0.1.22 — 2026-12-10

- Modo claro/escuro: aberto por outro módulo (erp-vendas, erp-producao › Produtos), o Estoque abre no mesmo modo de quem abriu, como já acontecia ao abrir pelo Master.

## 0.1.21 — 2026-12-10

- Login: o desenho de fundo passa a ser caixas etiquetadas empilhadas num palete, no lugar das barras empilhadas.

## 0.1.20 — 2026-12-09

- Banco do ERP por login (`server/banco.ts`, igual ao BM-Master): quem está em `bmsoft.login_banco` abre o banco dele; os demais, o banco padrão.
- Listas de preço: o critério Região mostra só as regiões do grupo de empresas (`cad_regioes.grupo_id`).

## 0.1.19 — 2026-12-08

- Acesso por módulo: o login, a entrada pelo BM-Master e a sessão já aberta conferem se o módulo está liberado para a empresa (`sys_empresas_modulos`, no BM-Master) e, para o operador, também para o usuário (`sys_usuarios_modulos`). Nada marcado = liberado; o super sempre entra.
- Estoque: o material em poder de terceiros (localização do tipo `terceiros`, do erp-producao) fica fora do saldo disponível e continua no custo médio. A opção Estoque do produto avisa isso na linha.

## 0.1.18 — 2026-12-07

- Comentário do login com o nome novo do BM-ERP Lite (erp-lite). Nada muda no uso.

## 0.1.17 — 2026-12-07

- Login: usuário de grupo com a edição Lite (marcada no BM-Master em Grupos, `sys_grupos.config.edicao`) não entra mais neste módulo e é avisado para usar o BM-ERP Lite. Grupo sem a marca entra como antes.

## 0.1.16 — 2026-12-02

- Produto com a chave "Vai para a cozinha" (`cad_produtos.cozinha`, script `extras/2026-12-02_pdv_contas_cozinha.sql` do erp-pdv), só quando alguma filial do grupo é bar/restaurante (`paf_restaurante`): lançado numa mesa ou comanda, aparece na tela da cozinha do erp-pdv até ficar pronto.
- Chave "É serviço" na alteração do produto: trocar entre mercadoria e serviço abre os Dados fiscais ao salvar, para completar o NCM ou o cTribNac; virando serviço, saem NCM, CEST e os demais campos de mercadoria.
- IAT e IPPT sempre validados ao salvar, também nos grupos com PAF.

## 0.1.15 — 2026-11-30

- Entrada por link de outro módulo: `/api/entrar?sso=<token>&ir=produtos` abre a sessão com o token de 5 min assinado com o SESSION_SECRET (formato do erp-nfe/erp-nfs) e vai direto para Produtos; usado pela opção Produtos do erp-vendas. Ao Sair, a aba fecha, como na entrada pelo Master.

## 0.1.14 — 2026-11-29

- Produtos: ação "Clonar" abre a inclusão já preenchida com o cadastro e os dados fiscais; SKU e código de barras ficam em branco, e variantes, composição, embalagens e imagens não vão junto.
- Produtos (formulário): botão "+" ao lado da Marca cadastra a marca (ou reaproveita a de mesmo nome) e já a escolhe.
- Produtos (formulário): saem o Custo do produto e o Preço Custo da variante, porque o custo vem das entradas (custo médio); na alteração o valor gravado fica como está.
- Produtos (serviço): com "É serviço" somem tipo, peso, medidas e "Controla lote"; na inclusão aparecem cTribNac (lista da LC 116, obrigatório e validado no servidor), código municipal, NBS, alíquota do ISS e ISS retido.
- Dados fiscais (serviço): sai a Classificação fiscal (NCM, CEST); o quadro IBS/CBS passa para a seção "Serviço (NFS-e)", pela NBS.

## 0.1.13 — 2026-11-29

- Dados fiscais do produto (grupo com PAF): mercadoria não grava sem NCM e CEST.
- Produtos incompletos para o PAF: a lista aponta também preço de venda, unidade, NCM e CEST faltando.
- Grupo usa PAF quando qualquer filial dele tem PAF, mesmo inativa.

## 0.1.12 — 2026-11-29

- PAF por filial (`sys_empresas.paf_uf`): o cadastro só segue as regras do PAF (CST do ICMS no Simples, preço, CEST, GTIN ou "Sem GTIN", lista de tributação incompleta) se alguma filial ativa do grupo usa o PAF; sem PAF, CSOSN basta, código de barras interno é aceito e IAT/IPPT têm padrão. cClassTrib continua obrigatório.

## 0.1.11 — 2026-11-26

- Produtos: altura, largura e comprimento (cm) no cadastro, para a cubagem do erp-wms (script `extras/2026-11-26_produtos_dimensoes.sql`); o peso (kg), que aparecia no formulário mas não era gravado, agora grava. Vazio = não informado.
- Embalagens: peso e medidas da embalagem fechada, com o volume em m³; sem peso, o WMS usa fator × peso do produto.
- Produtos: ação "B2B" com os dados do produto no portal B2B (publicado, aplicação, múltiplo de venda, promoção, estoque mínimo e descontos por volume); canal "B2B" nas listas de preço.
- Listas: modo botões na coluna Ações (ícone ao lado de "Ações"), gravado no "Salvar Configuração"; ação que não vale na linha aparece desativada em cinza em vez de sumir.

## 0.1.10 — 2026-11-23

- Marca BM na tela: mensagens e textos citam o "BM-Master" (no lugar de "ERP-Master"). Vale para os erros do Serper e do certificado.

## 0.1.9 — 2026-11-23

- Custo médio nos lançamentos: entradas recalculam o médio da filial (e o `preco_custo` do lote), saídas mantêm; gravados em `custo_medio` e `estoque_valor` do movimento.
- Movimento: colunas "Custo Médio" e "Valor em Estoque"; editar um movimento limpa as duas.
- Produtos: toggle "Controla lote" (`cad_produtos.controla_lote`, script `erp-compras/extras/2026-11-23_produtos_controla_lote.sql`).
- Nome "ERP-Master" no lugar de "BM-Master" em mensagens e comentários.

## 0.1.8 — 2026-11-23

- PAF-NFC-e (Requisito VII): grupo tributário exige CST do ICMS (também no Simples) e cClassTrib; mercadoria e serviço só com grupo completo; preço de venda e unidade obrigatórios; variantes com preço e GTIN válidos; aviso e lista dos produtos com tributação incompleta (sem eles o Arquivo I do PAF não é gerado); Dados fiscais mostram o cProd real (GTIN ou id).
- Vendas do PAF podem deixar o saldo negativo (script `extras/2026-11-23_saldo_negativo.sql`); a entrada que repõe passa.
- Listas de preço: critério "Clube de descontos", usado pelo PDV.
- Aviso "MENU FISCAL INACESSÍVEL NESTA TELA" em todas as telas; sai a rota antiga de produtos (produtosV2).

## 0.1.7 — 2026-11-21

- Categorias: chave "Pesquisa no PDV" (`pdv_pesquisa`), que põe a categoria e as subcategorias na pesquisa por categoria do caixa (código 77).

## 0.1.6 — 2026-11-20

- Dados fiscais do produto, para o PAF-NFC-e de SC (Requisito VII):
  - campos IAT (arredondamento ou truncamento) e IPPT (produção própria ou terceiros), das colunas do script `extras/2026-11-20_paf_nfce.sql` do erp-pdv;
  - CEST obrigatório quando o grupo tributário tem substituição tributária (CSOSN 201, 202, 203 ou 500; CST 10, 30, 60 ou 70), na tela e na gravação.
  - Teste: `npx tsx --env-file=.env server/produtos.check.ts`.

## 0.1.5 — 2026-11-19

- Nova tela Dados Fiscais (menu Tabelas), com uma aba por tabela:
  - Grupos tributários: cadastro (inclusão e edição; grupo fora de uso fica inativo) e botão "Grupos padrão", que cria os grupos principais do tipo da empresa (Simples Nacional, Lucro Presumido ou Lucro Real).
  - NCM, CEST, cClassTrib e Anexos da LC 214, cada uma com o botão Atualizar que baixa a tabela da fonte oficial (Siscomex, CONFAZ e Conformidade Fácil da SVRS, com o certificado da empresa; no máximo uma vez por dia).
  - Nos Anexos, a linha escolhida mostra os anexos e cClassTrib do código num quadro de altura fixa.
- Grupo tributário aceita CSOSN 500 e CST 60 (ICMS já retido por substituição tributária).
- Dados fiscais do produto: o quadro de IBS/CBS (anexos e cClassTrib do NCM) virou componente próprio.
- Listas: clicar nos "..." ou num ícone da coluna Ações também seleciona a linha.
- Campos: moldura mais clara e, no foco, moldura de 2px na cor da barra (também com a lista do select aberta); seta do select encostada à direita.
- Lista de preços: vendedores vêm do cadastro de vendedores do erp-vendas (cad_vendedores), das empresas do grupo.
- Conexão com o banco: fecha as conexões paradas antes de reaproveitar (evita ECONNRESET).
- Saem os scripts de carga do CEST e do IBS/CBS (a carga agora é pela tela).

## 0.1.4 — 2026-11-19

- Dicas (tooltips) no padrão BMsoft em todo o app: caixa escura com seta no lugar da dica nativa do navegador.
- Nova tela Chassi (consulta de VIN).
- Imagens do produto (Vercel Blob e busca na web).
- Estoque por localização.
- Lista e filtro ficam guardados.

## 0.1.3 — 2026-11-18

- Ícone do app (favicon e ícone do projeto na Vercel) igual ao card do Estoque no BM-Master: caixa branca em fundo verde (`public/favicon.svg`), como no erp-crm.

## 0.1.2 — 2026-11-18

- API convertida para o padrão do erp-crm: as rotas no formato Next (`app/api/**/route.ts`) viraram routers Express por recurso em `server/*.ts`, montados em `server/app.ts` (`createApp()`); saem os adaptadores `next-server`/`next-headers`.
- Publicação na Vercel: `api/index.ts` (função com a API) e `vercel.json` (rewrite de `/api/*`, região gru1). Antes só o front-end subia e o login dava "erro ao conectar ao servidor".
- Arquivos de servidor de `lib/` movidos para `server/` (db, session, empresa, estoque, config-grid, acessoErp, produtos-relacionados); imports relativos com `.js`.
- Build no padrão do erp-crm: `vite build` + `esbuild` gerando `build/server.cjs` (`npm start`).
- Selects com seta em chevron fino cinza (escurece no hover, gira com a lista aberta); grids abrem com linhas de grade horizontais e verticais quando o usuário não tem configuração salva.

## 0.1.1 — 2026-11-11

- Primeiro envio do projeto ao repositório GitHub bm-estoque.
