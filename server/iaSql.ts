import pkg from 'node-sql-parser';
import { masterPool } from './db.js';

const { Parser } = pkg as any;

/**
 * Consultas SQL do Assistente IA (só leitura), sempre isoladas pela sessão:
 * a IA escreve o SELECT com os nomes reais das tabelas e o servidor põe na frente um WITH com o mesmo nome de cada
 * tabela usada, já filtrada pelo grupo/empresa da sessão (no MySQL 8 a CTE "cad_produtos AS (SELECT … FROM cad_produtos
 * WHERE grupo_id = ?)" lê a tabela de verdade e esconde a original do resto da consulta). Tabela fora da lista não roda;
 * coluna fora da lista não existe na CTE. Cada tabela só aparece se o perfil do usuário libera a tela dela.
 */

type Filtro = 'grupo' | 'empresa' | 'publica' | ((g: string, e: string) => string);
interface Tabela {
  desc: string;
  tela: string; // opção do menu que libera a tabela (perfil do usuário)
  filtro: Filtro;
  sem?: string[]; // colunas que nunca saem (imagem em base64 etc.)
}

// Filhas sem grupo/empresa: ligadas ao grupo pela tabela pai
const doProduto = (col = 'produto_id'): Filtro => (g) => `${col} IN (SELECT id FROM cad_produtos WHERE grupo_id = ${g})`;

export const TABELAS: Record<string, Tabela> = {
  cad_produtos: { desc: 'Produtos e serviços do grupo', tela: '/produtos', filtro: 'grupo' },
  cad_produtos_variantes: { desc: 'Variantes (grade) dos produtos', tela: '/produtos', filtro: doProduto() },
  cad_produtos_embalagens: { desc: 'Embalagens dos produtos (fator, código de barras, preço)', tela: '/produtos', filtro: doProduto() },
  cad_produtos_imagens: { desc: 'Imagens dos produtos (sem a imagem)', tela: '/produtos', filtro: doProduto(), sem: ['url'] },
  cad_produtos_similares: { desc: 'Produtos similares', tela: '/produtos', filtro: doProduto() },
  cad_produtos_sugestoes: { desc: 'Produtos sugeridos na venda', tela: '/produtos', filtro: doProduto() },
  cad_produtos_composicao: { desc: 'Composição (kit/ficha) dos produtos', tela: '/produtos', filtro: doProduto('produto_pai_id') },
  cad_produtos_atributos_produtos: { desc: 'Atributos ligados a cada produto', tela: '/produtos', filtro: doProduto() },
  cad_produtos_variante_atributos: {
    desc: 'Valores de atributo de cada variante',
    tela: '/produtos',
    filtro: (g) => `variante_id IN (SELECT v.id FROM cad_produtos_variantes v JOIN cad_produtos p ON p.id = v.produto_id WHERE p.grupo_id = ${g})`,
  },
  cad_produtos_lotes: { desc: 'Lotes (validade, custo, fornecedor)', tela: '/produtos', filtro: 'grupo' },
  cad_produtos_categorias: { desc: 'Categorias (árvore por categoria_pai)', tela: '/categorias', filtro: 'grupo' },
  cad_produtos_marcas: { desc: 'Marcas', tela: '/marcas', filtro: 'grupo' },
  cad_produtos_unidades_medida: { desc: 'Unidades de medida', tela: '/unidades', filtro: 'grupo' },
  cad_produtos_atributos: { desc: 'Atributos (cor, tamanho…)', tela: '/atributos', filtro: 'grupo' },
  cad_produtos_atributos_valores: {
    desc: 'Valores de cada atributo',
    tela: '/atributos',
    filtro: (g) => `atributo_id IN (SELECT id FROM cad_produtos_atributos WHERE grupo_id = ${g})`,
  },
  cad_produtos_localizacoes: { desc: 'Locais de estoque da filial (árvore por pai_id)', tela: '/localizacoes', filtro: 'empresa' },
  est_estoque_movimentacoes: { desc: 'Movimentações de estoque da filial (tipo, quantidade, custo, data em date_insert)', tela: '/movimento', filtro: 'empresa' },
  est_estoque_saldo: {
    desc: 'Saldo por lote e local da filial (quantidade, reservado)',
    tela: '/movimento',
    filtro: (_g, e) => `localizacao_id IN (SELECT id FROM cad_produtos_localizacoes WHERE empresa_id = ${e})`,
  },
  fis_grupos_tributarios: { desc: 'Grupos tributários do grupo', tela: '/dados-fiscais', filtro: 'grupo' },
  fis_ncm: { desc: 'Tabela oficial de NCM', tela: '/dados-fiscais', filtro: 'publica' },
  fis_cest: { desc: 'Tabela oficial de CEST', tela: '/dados-fiscais', filtro: 'publica' },
  fis_cclass_trib: { desc: 'cClassTrib (IBS/CBS)', tela: '/dados-fiscais', filtro: 'publica' },
  fis_cfop: { desc: 'Tabela de CFOP', tela: '/dados-fiscais', filtro: 'publica' },
  fis_ibscbs_anexos: { desc: 'Anexos da LC 214', tela: '/dados-fiscais', filtro: 'publica' },
};

// Nome de coluna que nunca sai, em qualquer tabela
const SENSIVEL = /senha|token|chave|secret|hash|certificado|^config$/i;
// Funções e construções que não cabem numa consulta de leitura
const PROIBIDO = /\b(load_file|sleep|benchmark|get_lock|release_lock|is_free_lock|master_pos_wait|source_pos_wait|into|outfile|dumpfile|for\s+update|lock\s+in\s+share\s+mode|handler|procedure)\b|@/i;
const MAX_LINHAS = 200;

/** Colunas de cada tabela no banco do usuário (cache por banco) */
const colunasCache = new Map<string, Map<string, string[]>>();
async function colunas(): Promise<Map<string, string[]>> {
  const [[{ bd }]]: any = await masterPool.query('SELECT DATABASE() AS bd');
  let m = colunasCache.get(bd);
  if (!m) {
    const [r]: any = await masterPool.query(
      `SELECT table_name AS t, column_name AS c FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name IN (?) ORDER BY table_name, ordinal_position`,
      [Object.keys(TABELAS)],
    );
    m = new Map();
    for (const { t, c } of r) {
      if (SENSIVEL.test(c) || TABELAS[t]?.sem?.includes(c)) continue;
      m.set(t, [...(m.get(t) || []), c]);
    }
    colunasCache.set(bd, m);
  }
  return m;
}

/** Tabelas que o perfil libera (opcoes null = todas) e que existem no banco */
async function liberadas(opcoes: string[] | null) {
  const cols = await colunas();
  return Object.entries(TABELAS).filter(([t, d]) => cols.has(t) && (!opcoes || opcoes.includes(d.tela)));
}

/** Esquema para a IA: tabelas e colunas que este usuário pode consultar */
export async function esquema(opcoes: string[] | null): Promise<string> {
  const cols = await colunas();
  const l = await liberadas(opcoes);
  if (!l.length) return 'Nenhuma tabela liberada para este usuário.';
  return l.map(([t, d]) => `${t}: ${d.desc}\n  ${cols.get(t)!.join(', ')}`).join('\n');
}

/** Confere e reescreve a consulta; devolve o SQL que vai rodar (com os parâmetros já como números) */
export async function prepararConsulta(sql: string, grupo: number, empresa: number, opcoes: string[] | null): Promise<string> {
  const q = String(sql || '').trim().replace(/;\s*$/, '');
  if (!q) throw new Error('Consulta vazia.');
  if (q.length > 5000) throw new Error('Consulta longa demais (máx. 5000 caracteres).');
  if (PROIBIDO.test(q)) throw new Error('A consulta usa algo que não é permitido (INTO, variáveis @, SLEEP, LOAD_FILE, FOR UPDATE…).');

  const parser = new Parser();
  const opt = { database: 'MySQL' };
  let ast: any;
  try {
    ast = parser.astify(q, opt);
  } catch (e: any) {
    throw new Error(`SQL inválido: ${String(e?.message || e).slice(0, 300)}`);
  }
  const stmts = Array.isArray(ast) ? ast : [ast];
  if (stmts.length !== 1 || stmts[0]?.type !== 'select') throw new Error('Só uma consulta SELECT por vez.');

  const proprias = new Set<string>((stmts[0].with || []).map((w: any) => String(w?.name?.value ?? w?.name ?? '').toLowerCase()));
  const permitidas = new Map(await liberadas(opcoes));
  const usadas = new Set<string>();
  for (const ref of parser.tableList(q, opt) as string[]) {
    const [, bd, tab] = ref.split('::');
    const t = tab.toLowerCase();
    if (bd && bd !== 'null') throw new Error(`Não é permitido citar outro banco/esquema (${bd}.${tab}).`);
    if (proprias.has(t)) {
      if (TABELAS[t]) throw new Error(`Use outro nome no WITH: "${t}" é uma tabela do sistema.`);
      continue;
    }
    if (!permitidas.has(t)) throw new Error(`Tabela "${tab}" não disponível para este usuário. Use esquema_banco para ver as liberadas.`);
    usadas.add(t);
  }
  if (!usadas.size) throw new Error('A consulta precisa usar pelo menos uma tabela liberada.');

  // Valores da sessão, nunca da IA; inteiros, então entram direto no texto
  const g = String(Math.trunc(Number(grupo)));
  const e = String(Math.trunc(Number(empresa)));
  if (!/^\d+$/.test(g) || !/^\d+$/.test(e)) throw new Error('Sessão sem grupo/empresa.');
  const cols = await colunas();
  const ctes = [...usadas].map((t) => {
    const d = TABELAS[t];
    const onde = d.filtro === 'grupo' ? `grupo_id = ${g}` : d.filtro === 'empresa' ? `empresa_id = ${e}` : d.filtro === 'publica' ? '1 = 1' : d.filtro(g, e);
    return `\`${t}\` AS (SELECT ${cols.get(t)!.map((c) => `\`${c}\``).join(', ')} FROM \`${t}\` WHERE ${onde})`;
  });
  // A consulta da IA pode ter o próprio WITH: as nossas CTEs entram antes das dela
  const m = /^with(\s+recursive)?\s+/i.exec(q);
  return m ? `WITH${m[1] || ''} ${ctes.join(', ')}, ${q.slice(m[0].length)}` : `WITH ${ctes.join(', ')} ${q}`;
}

/** Roda numa transação somente leitura, com tempo máximo e limite de linhas */
export async function rodarConsulta(sqlFinal: string): Promise<{ linhas: any[]; cortado: boolean }> {
  const con: any = await masterPool.getConnection();
  try {
    await con.query('SET SESSION MAX_EXECUTION_TIME = 5000');
    await con.query(`SET SESSION sql_select_limit = ${MAX_LINHAS + 1}`);
    await con.query('START TRANSACTION READ ONLY');
    try {
      const [linhas]: any = await con.query(sqlFinal);
      return { linhas: linhas.slice(0, MAX_LINHAS), cortado: linhas.length > MAX_LINHAS };
    } finally {
      await con.query('ROLLBACK');
    }
  } finally {
    await con.query('SET SESSION MAX_EXECUTION_TIME = DEFAULT, sql_select_limit = DEFAULT').catch(() => {});
    con.release();
  }
}
