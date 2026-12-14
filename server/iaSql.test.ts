// Consultas SQL do Assistente IA: bloqueios e isolamento por grupo/filial, no banco da demonstração.
// Rodar:  npx tsx server/iaSql.test.ts
import 'dotenv/config';
import assert from 'node:assert/strict';
import { comBanco } from './banco.js';
import { masterPool } from './db.js';
import { prepararConsulta, rodarConsulta } from './iaSql.js';

const BANCO = 'bmerp_999999';

await comBanco(BANCO, async () => {
  // Um grupo e uma filial com produtos, e outro grupo qualquer para comparar
  const [[a]]: any = await masterPool.query(
    'SELECT p.grupo_id g, (SELECT MIN(e.id) FROM sys_empresas e WHERE e.grupo_id = p.grupo_id) e, COUNT(*) n FROM cad_produtos p GROUP BY p.grupo_id ORDER BY n DESC LIMIT 1',
  );
  const [[total]]: any = await masterPool.query('SELECT COUNT(*) n FROM cad_produtos');
  const rodar = async (sql: string, opcoes: string[] | null = null) => (await rodarConsulta(await prepararConsulta(sql, a.g, a.e, opcoes))).linhas;
  const recusa = (sql: string, trecho: RegExp, opcoes: string[] | null = null) =>
    assert.rejects(prepararConsulta(sql, a.g, a.e, opcoes), trecho, sql);

  // Isolamento: só os produtos do grupo, mesmo pedindo "todos", em subconsulta, UNION ou no WITH da IA
  assert.equal(Number((await rodar('SELECT COUNT(*) n FROM cad_produtos'))[0].n), Number(a.n));
  assert.equal(Number((await rodar('SELECT COUNT(*) n FROM cad_produtos WHERE 1=1 OR grupo_id <> 0'))[0].n), Number(a.n));
  assert.equal(Number((await rodar('SELECT (SELECT COUNT(*) FROM cad_produtos) n FROM cad_produtos_marcas LIMIT 1'))[0]?.n ?? a.n), Number(a.n));
  assert.equal(Number((await rodar('WITH x AS (SELECT id FROM cad_produtos) SELECT COUNT(*) n FROM x'))[0].n), Number(a.n));
  const g = await rodar('SELECT DISTINCT grupo_id FROM cad_produtos');
  assert.deepEqual(g.map((r: any) => Number(r.grupo_id)), [Number(a.g)]);
  if (Number(total.n) > Number(a.n)) console.log(`isolamento: ${a.n} de ${total.n} produtos (grupo ${a.g})`);

  // Bloqueios
  await recusa('SELECT * FROM sys_usuarios', /não disponível/);
  await recusa('SELECT nome FROM cad_produtos UNION SELECT login FROM sys_usuarios', /não disponível/);
  await recusa('SELECT * FROM cad_produtos WHERE id IN (SELECT id FROM sys_grupos)', /não disponível/);
  await recusa('SELECT * FROM bmerp_000001.cad_produtos', /outro banco/);
  await recusa('SELECT table_name FROM information_schema.tables', /outro banco/);
  await recusa('DELETE FROM cad_produtos', /SELECT/);
  await recusa('SELECT 1; DELETE FROM cad_produtos', /SELECT/);
  await recusa('SELECT nome INTO @x FROM cad_produtos', /não é permitido/);
  await recusa('SELECT SLEEP(10) FROM cad_produtos', /não é permitido/);
  await recusa('SELECT LOAD_FILE("/etc/passwd") FROM cad_produtos', /não é permitido/);
  await recusa('WITH cad_produtos AS (SELECT 1) SELECT * FROM cad_produtos', /outro nome/);
  await recusa('SELECT 1', /pelo menos uma tabela/);
  // Perfil: sem a tela Movimento, as tabelas dela não existem para o usuário
  await recusa('SELECT COUNT(*) FROM est_estoque_saldo', /não disponível/, ['/produtos']);
  assert.ok(await rodar('SELECT COUNT(*) n FROM cad_produtos', ['/produtos']));
  // Coluna fora da lista (imagem em base64) não existe
  await assert.rejects(rodar('SELECT url FROM cad_produtos_imagens'), /Unknown column/);
  // Limite de linhas
  const { linhas, cortado } = await rodarConsulta(await prepararConsulta('SELECT a.id FROM fis_ncm a', a.g, a.e, null));
  assert.ok(linhas.length <= 200 && (cortado || linhas.length < 200));
});

console.log('iaSql: ok');
process.exit(0);
