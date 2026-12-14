import { Router, Request, Response } from 'express';
import { getIronSession } from 'iron-session';
import { sessionOptions, SessionData } from './session.js';
import { masterPool } from './db.js';
import { empresaDa, grupoDa } from './empresa.js';

/**
 * Histórico do Assistente IA (tabela ia_conversas, script D:/projetos/sqls/2026-12-14_ia_conversas.sql):
 * cada usuário só lista, abre, grava e apaga as próprias conversas, sempre dentro do grupo da sessão.
 * Sem a tabela no banco, o painel funciona sem histórico (semTabela).
 */
const MODULO = 'estoque';
const semTabela = (e: any) => e?.code === 'ER_NO_SUCH_TABLE';

export function createIaConversasRouter() {
  const router = Router();

  const dono = async (req: Request, res: Response) => {
    const s = await getIronSession<SessionData>(req, res, sessionOptions);
    if (!s.isLoggedIn || !s.userId) {
      res.status(401).json({ error: 'Não autorizado' });
      return null;
    }
    return { usuario: Number(s.userId), grupo: grupoDa(s), empresa: empresaDa(s) };
  };
  const erro = (res: Response, e: any) =>
    semTabela(e) ? res.json({ semTabela: true }) : res.status(500).json({ error: String(e?.message || e) });

  router.get('/ia/conversas', async (req, res) => {
    const d = await dono(req, res);
    if (!d) return;
    try {
      const [r]: any = await masterPool.query(
        'SELECT id, titulo, atualizado_em FROM ia_conversas WHERE usuario_id = ? AND grupo_id = ? AND modulo = ? ORDER BY atualizado_em DESC, id DESC LIMIT 100',
        [d.usuario, d.grupo, MODULO],
      );
      res.json({ conversas: r });
    } catch (e) {
      erro(res, e);
    }
  });

  router.get('/ia/conversas/:id', async (req, res) => {
    const d = await dono(req, res);
    if (!d) return;
    try {
      const [[c]]: any = await masterPool.query(
        'SELECT id, titulo, registros, mensagens FROM ia_conversas WHERE id = ? AND usuario_id = ? AND grupo_id = ?',
        [Number(req.params.id), d.usuario, d.grupo],
      );
      if (!c) return res.status(404).json({ error: 'Conversa não encontrada.' });
      const json = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v);
      res.json({ id: c.id, titulo: c.titulo, registros: json(c.registros), mensagens: json(c.mensagens) });
    } catch (e) {
      erro(res, e);
    }
  });

  // Grava ao fim de cada pedido: sem id cria, com id atualiza (só a do próprio usuário)
  router.post('/ia/conversas', async (req, res) => {
    const d = await dono(req, res);
    if (!d) return;
    const { id, registros, mensagens } = req.body || {};
    if (!Array.isArray(registros) || !Array.isArray(mensagens) || !registros.length) return res.status(400).json({ error: 'Conversa vazia.' });
    const titulo = String(req.body?.titulo || 'Conversa').replace(/\s+/g, ' ').trim().slice(0, 200) || 'Conversa';
    try {
      if (id) {
        const [r]: any = await masterPool.query(
          'UPDATE ia_conversas SET registros = ?, mensagens = ? WHERE id = ? AND usuario_id = ? AND grupo_id = ?',
          [JSON.stringify(registros), JSON.stringify(mensagens), Number(id), d.usuario, d.grupo],
        );
        if (r.affectedRows) return res.json({ id: Number(id) });
      }
      const [r]: any = await masterPool.query(
        'INSERT INTO ia_conversas (grupo_id, empresa_id, usuario_id, modulo, titulo, registros, mensagens) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [d.grupo, d.empresa || null, d.usuario, MODULO, titulo, JSON.stringify(registros), JSON.stringify(mensagens)],
      );
      res.json({ id: r.insertId });
    } catch (e) {
      erro(res, e);
    }
  });

  // Histórico de conversa não é movimentação: apagar de verdade
  router.delete('/ia/conversas/:id', async (req, res) => {
    const d = await dono(req, res);
    if (!d) return;
    try {
      await masterPool.query('DELETE FROM ia_conversas WHERE id = ? AND usuario_id = ? AND grupo_id = ?', [Number(req.params.id), d.usuario, d.grupo]);
      res.json({ ok: true });
    } catch (e) {
      erro(res, e);
    }
  });

  return router;
}
