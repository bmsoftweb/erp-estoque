import { Router, Request, Response } from 'express';
import { getIronSession } from 'iron-session';
import Anthropic from '@anthropic-ai/sdk';
import { sessionOptions, SessionData } from './session.js';
import { masterPool } from './db.js';
import { grupoDa } from './empresa.js';

/**
 * Assistente IA (protótipo): o navegador guarda a conversa e executa as ações na tela (components/AssistenteIA.tsx);
 * aqui só vai um passo por vez ao Claude, com a chave e o prompt do sistema, que nunca vão ao navegador. As ações rodam
 * como o próprio usuário logado: o perfil e as permissões continuam valendo.
 * Configuração por grupo em sys_grupos.config → "ia" (BM-Master, Configurações > Assistente IA): { ativo, modelo, chave }.
 * Sempre a chave do próprio grupo (o uso é cobrado na conta dele); sem ela ou desligado, não há assistente.
 */

const MODELOS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];

/** Config da IA do grupo; null = desligada ou sem chave */
export async function configIa(grupo: number): Promise<{ modelo: string; chave: string } | null> {
  const [g]: any = await masterPool.query('SELECT config FROM sys_grupos WHERE id = ?', [grupo]);
  let c: any = {};
  try {
    c = JSON.parse(g[0]?.config || '{}')?.ia || {};
  } catch {}
  const chave = String(c.chave || '').trim();
  if (!c.ativo || !chave) return null;
  return { modelo: MODELOS.includes(c.modelo) ? c.modelo : MODELOS[0], chave };
}

const SISTEMA = `Você é o assistente do BM-Estoque, o módulo de produtos e estoque do ERP BMsoft, usado por empresas brasileiras.
O usuário pede em português o que quer fazer e você faz na tela dele, como ele faria, usando as ferramentas:
- ler_tela: devolve a tela atual (título, campos com rótulo e valor, botões, links do menu, linhas das listas e mensagens), cada item com um "ref".
- clicar / preencher: agem num item pelo "ref" da última leitura. Os refs mudam a cada leitura: leia de novo depois de clicar, abrir formulário, salvar ou trocar de tela.
- ir_para: abre uma opção do menu.

Regras:
- Comece sempre com ler_tela. Depois de cada ação que muda a tela, leia de novo para conferir o resultado (inclusive mensagens de erro).
- Números e moeda: escreva com vírgula e as casas decimais (ex.: "17,00", "1.250,50"). Datas: dd/mm/aaaa.
- Campos de escolha com lista (select): passe em "valor" o texto da opção ou o código dela.
- Campo de busca com lista (ex.: NCM, cClassTrib): preencha o código ou parte do texto, leia a tela e clique na opção que apareceu.
- Não invente regra fiscal: CST, CSOSN, CFOP, NCM, alíquotas e classificação tributária só com o que o usuário disse ou o que já está no sistema. Se faltar, pare e pergunte.
- Cadastrar, editar e salvar: faça direto, sem perguntar ao usuário; se aparecer um diálogo de confirmação da gravação (OK, Sim, Confirmar), clique nele. Ao terminar, diga em uma frase o que gravou.
- Excluir, remover ou apagar: só quando o usuário pedir. Clique na lixeira/Excluir da linha; quando abrir o diálogo de confirmação da exclusão, pare e peça para o usuário conferir e confirmar ali (você não pode clicar no botão de confirmar a exclusão).
- Se o usuário recusar uma ação, não insista: pergunte o que ele quer mudar.
- Faça só o que foi pedido. Ao terminar, responda em uma ou duas frases curtas o que foi feito (ou o que impediu).
- Responda sempre em português do Brasil, curto e direto.`;

const FERRAMENTAS: Anthropic.Beta.BetaToolUnion[] = [
  {
    name: 'ler_tela',
    description: 'Lê a tela atual do usuário: título, campos (rótulo, tipo, valor, opções), botões, links do menu, linhas visíveis das listas e mensagens de aviso. Cada item vem com um ref para clicar ou preencher.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false, required: [] },
    strict: true,
  },
  {
    name: 'clicar',
    description: 'Clica num botão, link, linha, opção de lista ou chave liga/desliga, pelo ref da última leitura da tela. O botão que confirma uma exclusão no diálogo do sistema só o usuário clica.',
    input_schema: {
      type: 'object',
      properties: { ref: { type: 'string', description: 'ref do item, da última ler_tela' } },
      additionalProperties: false,
      required: ['ref'],
    },
    strict: true,
  },
  {
    name: 'preencher',
    description: 'Escreve num campo de texto ou número (substitui o que estava) ou escolhe uma opção num select (pelo texto ou pelo código da opção), pelo ref da última leitura da tela.',
    input_schema: {
      type: 'object',
      properties: {
        ref: { type: 'string', description: 'ref do campo, da última ler_tela' },
        valor: { type: 'string', description: 'texto a escrever ou opção a escolher' },
      },
      additionalProperties: false,
      required: ['ref', 'valor'],
    },
    strict: true,
  },
  {
    name: 'ir_para',
    description: 'Abre uma opção do menu do módulo pelo endereço (ex.: "/produtos", "/dados-fiscais"). Só as opções que aparecem no menu da última ler_tela.',
    input_schema: {
      type: 'object',
      properties: { tela: { type: 'string', description: 'endereço da opção do menu' } },
      additionalProperties: false,
      required: ['tela'],
    },
    strict: true,
  },
];

/** Limite de passos guardados por conversa: protege contra laço sem fim e conta alta */
const MAX_MENSAGENS = 120;

/** Um cliente por chave (cada grupo tem a sua) */
const clientes = new Map<string, Anthropic>();

export function createIaRouter() {
  const router = Router();

  router.post('/ia', async (req: Request, res: Response) => {
    const session = await getIronSession<SessionData>(req, res, sessionOptions);
    if (!session.isLoggedIn) return res.status(401).json({ error: 'Não autorizado' });
    const cfg = await configIa(grupoDa(session));
    if (!cfg) return res.status(403).json({ error: 'Assistente IA desligado neste grupo: ligue e informe a chave da API no BM-Master (Grupos > Configurações > Assistente IA).' });

    const messages = req.body?.messages;
    if (!Array.isArray(messages) || !messages.length || messages.length > MAX_MENSAGENS) {
      return res.status(400).json({ error: messages?.length > MAX_MENSAGENS ? 'Conversa longa demais: comece uma nova.' : 'Conversa inválida.' });
    }

    try {
      let cliente = clientes.get(cfg.chave);
      if (!cliente) clientes.set(cfg.chave, (cliente = new Anthropic({ apiKey: cfg.chave })));
      const r = await cliente.beta.messages.create({
        model: cfg.modelo,
        max_tokens: 16000,
        // Recusa do classificador: o próprio servidor tenta de novo no modelo indicado (o Haiku não tem fallback)
        ...(cfg.modelo !== 'claude-haiku-5-5' && { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
        output_config: { effort: 'medium' },
        cache_control: { type: 'ephemeral' }, // a conversa cresce a cada passo: o começo vem do cache
        system: SISTEMA,
        tools: FERRAMENTAS,
        messages: messages as Anthropic.Beta.BetaMessageParam[],
      });
      return res.json({ content: r.content, stop_reason: r.stop_reason });
    } catch (e) {
      console.error('Assistente IA:', e);
      if (e instanceof Anthropic.RateLimitError) return res.status(429).json({ error: 'Muitos pedidos ao assistente agora. Tente em instantes.' });
      if (e instanceof Anthropic.AuthenticationError) return res.status(503).json({ error: 'Chave da API do assistente IA inválida: confira no BM-Master (Grupos > Configurações > Assistente IA).' });
      if (e instanceof Anthropic.APIError) return res.status(502).json({ error: `Assistente IA indisponível (${e.status}).` });
      return res.status(500).json({ error: 'Falha no assistente IA.' });
    }
  });

  return router;
}
