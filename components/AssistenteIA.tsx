import React, { useEffect, useRef, useState } from 'react';
import type Anthropic from '@anthropic-ai/sdk';
import { Download, Eraser, History, Loader2, Maximize2, Minimize2, Minus, Trash2, Send, Sparkles, Square, X } from 'lucide-react';
import { INPUT_CLASS } from './FormCrm';
import { AvisoErro } from './AvisoErro';
import { ConfirmDialog } from './ConfirmDialog';

/**
 * Assistente IA (protótipo): o usuário escreve o que quer e o Claude faz na tela, com um cursor mostrando cada passo.
 * A conversa fica aqui; cada passo vai ao /api/ia (server/ia.ts), que devolve o que o modelo quer fazer
 * (ler_tela, clicar, preencher, ir_para). As ações rodam no DOM desta aba, como se o usuário clicasse:
 * valem as mesmas telas, validações e permissões. Botão que grava pede a confirmação do usuário antes.
 */

type Msg = Anthropic.Beta.BetaMessageParam;
type Bloco = Anthropic.Beta.BetaContentBlock;
type Registro =
  | { tipo: 'usuario' | 'ia' | 'acao' | 'erro'; texto: string }
  | { tipo: 'tabela'; texto: string; linhas: Record<string, unknown>[]; cortado: boolean };

// ---------- Tabela do resultado (mostrar_tabela) ----------
const NUMERO = /^-?\d+(\.\d+)?$/;
const DATA = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/;
// Data que a própria consulta já formatou (DATE_FORMAT): só centraliza
const DATA_BR = /^\d{2}\/\d{2}\/\d{4}( \d{2}:\d{2}(:\d{2})?)?$/;
const tipoValor = (v: unknown) =>
  typeof v === 'number' || (typeof v === 'string' && NUMERO.test(v)) ? 'num' : typeof v === 'string' && (DATA.test(v) || DATA_BR.test(v)) ? 'data' : 'texto';
/** Valor no padrão brasileiro: decimais com vírgula (mínimo 2 casas), datas dd/mm/aaaa (com hora se tiver) */
function formatar(v: unknown): string {
  if (v === null || v === undefined) return '';
  const t = tipoValor(v);
  if (t === 'num') {
    const s = String(v);
    return s.includes('.') ? Number(s).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : s;
  }
  if (t === 'data' && DATA_BR.test(String(v))) return String(v);
  if (t === 'data') {
    const d = new Date(String(v).length === 10 ? `${v}T00:00:00` : String(v));
    const hora = d.getHours() || d.getMinutes();
    return hora ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : d.toLocaleDateString('pt-BR');
  }
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}
/** CSV para o Excel: separador ";", UTF-8 com BOM */
function baixarCsv(titulo: string, linhas: Record<string, unknown>[]) {
  const cols = Object.keys(linhas[0] || {});
  const cel = (s: string) => (/[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const csv = [cols.map(cel).join(';'), ...linhas.map((l) => cols.map((c) => cel(formatar(l[c]))).join(';'))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `${titulo.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'tabela'}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
function TabelaIA({ titulo, linhas, cortado, grande }: { titulo: string; linhas: Record<string, unknown>[]; cortado: boolean; grande: boolean }) {
  const cols = Object.keys(linhas[0] || {});
  const tipos = cols.map((c) => tipoValor(linhas.find((l) => l[c] !== null && l[c] !== undefined)?.[c]));
  const alinhar = (i: number) => (tipos[i] === 'num' ? 'text-right' : tipos[i] === 'data' ? 'text-center' : 'text-left');
  return (
    <div className="self-stretch flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-stone-700 dark:text-stone-200 truncate">{titulo}</span>
        {linhas.length > 0 && (
          <button
            type="button"
            onClick={() => baixarCsv(titulo, linhas)}
            title="Baixar"
            data-dica-desc="Planilha CSV (abre no Excel)"
            className="shrink-0 flex items-center gap-1 h-6 px-2 rounded-md text-[10px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Baixar
          </button>
        )}
      </div>
      {linhas.length ? (
        <div className={`${grande ? 'max-h-[60vh]' : 'max-h-64'} overflow-auto rounded-md border border-stone-200 dark:border-stone-700`}>
          <table className="w-full text-[11px] border-collapse">
            <thead className="sticky top-0 bg-stone-50 dark:bg-stone-800">
              <tr>
                {cols.map((c, i) => (
                  <th key={c} className={`px-2 py-1 font-semibold uppercase text-[10px] text-stone-500 dark:text-stone-400 border-b border-stone-200 dark:border-stone-700 whitespace-nowrap ${alinhar(i)}`}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {linhas.map((l, j) => (
                <tr key={j} className="border-b last:border-b-0 border-stone-100 dark:border-stone-800">
                  {cols.map((c, i) => (
                    <td key={c} className={`px-2 py-1 whitespace-nowrap text-stone-700 dark:text-stone-200 ${alinhar(i)}`}>
                      {formatar(l[c])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <span className="text-[11px] text-stone-500">Nenhuma linha.</span>
      )}
      <span className="text-[10px] text-stone-400">
        {linhas.length} linha(s){cortado ? ' (só as 200 primeiras)' : ''}
      </span>
    </div>
  );
}

/**
 * Cadastrar, editar, salvar e os "OK/Sim" de gravação o assistente clica sozinho. Na exclusão ele clica na lixeira,
 * mas o botão de exclusão do diálogo de confirmação do sistema só o usuário clica: o assistente para ali.
 */
const EXCLUI = /\b(excluir|remover|apagar|deletar)\b/i;
/** Passos de ferramenta por pedido: trava contra laço sem fim */
const MAX_PASSOS = 40;
/** Itens e linhas por leitura: a tela inteira de uma lista grande não cabe nem é útil */
const MAX_ITENS = 250;
const MAX_LINHAS = 30;

/** O modelo responde em markdown: só o **negrito** vira <b> (o resto fica como texto) */
const negrito = (t: string) => t.split(/\*\*(.+?)\*\*/g).map((p, i) => (i % 2 ? <b key={i}>{p}</b> : p));

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Texto do elemento com espaço entre os pedaços (textContent cola "Componentes" no contador "3" ao lado) */
const texto = (el: Element | null | undefined) => {
  if (!el) return '';
  const partes: string[] = [];
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) partes.push(n.textContent ?? '');
  return partes.join(' ').replace(/\s+/g, ' ').trim();
};
const visivel = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[data-ia-ignorar]');
const dica = (el: Element) => el.getAttribute('aria-label') || el.getAttribute('title') || (el as HTMLElement).dataset?.dicaTitle || '';

/** Rótulo do campo: o <label> do Campo (FormCrm) que só tem este controle, aria-label, dica ou placeholder */
function rotulo(el: Element): string {
  let p = el.parentElement;
  for (let i = 0; p && i < 4; i++, p = p.parentElement) {
    const l = p.querySelector('label');
    if (l && !l.contains(el) && p.querySelectorAll('input:not([type=hidden]), select, textarea').length === 1) return texto(l);
  }
  return dica(el) || el.getAttribute('placeholder') || '';
}

export const AssistenteIA: React.FC<{ abertura: number; onFechar: () => void }> = ({ abertura, onFechar }) => {
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [pedido, setPedido] = useState('');
  const [rodando, setRodando] = useState(false);
  // Minimizado enquanto trabalha (a tela fica livre para ver o que ele faz); volta aberto ao terminar
  const [minimizado, setMinimizado] = useState(false);
  // Maximizado: ocupa a área ao lado do menu (tabelas largas, conversas longas)
  const [grande, setGrande] = useState(false);
  const [erro, setErro] = useState('');
  const conversa = useRef<Msg[]>([]);
  const refs = useRef(new Map<string, Element>());
  const parar = useRef(false);
  const fim = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const realce = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  // Histórico (tabela ia_conversas): a conversa é gravada ao fim de cada pedido
  const conversaId = useRef<number | null>(null);
  // Contêiner da busca na web (a API devolve o id; vale para a conversa inteira)
  const container = useRef<string | null>(null);
  const gravarAoTerminar = useRef(false);
  const [historico, setHistorico] = useState<{ id: number; titulo: string; atualizado_em: string }[] | null>(null);
  const [semHistorico, setSemHistorico] = useState(false);
  const [apagar, setApagar] = useState<{ id: number; titulo: string } | null>(null);

  useEffect(() => {
    fim.current?.scrollIntoView({ block: 'end' });
  }, [registros]);
  // Clique no botão do menu com o painel minimizado: mostra de novo
  useEffect(() => setMinimizado(false), [abertura]);
  // Painel à vista e parado: o foco vai para o campo da mensagem (ao abrir, ao reabrir e quando a IA termina)
  useEffect(() => {
    if (!minimizado && !rodando) campo.current?.focus();
  }, [minimizado, rodando, abertura]);
  const anotar = (r: Registro) => setRegistros((l) => [...l, r]);

  // ---------- Histórico ----------
  // Grava quando o pedido termina: aqui os registros já estão atualizados
  useEffect(() => {
    if (rodando || !gravarAoTerminar.current || !registros.length) return;
    gravarAoTerminar.current = false;
    const titulo = registros.find((r) => r.tipo === 'usuario')?.texto || 'Conversa';
    fetch('/api/ia/conversas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: conversaId.current, titulo, registros, mensagens: conversa.current }),
    })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (d.semTabela) return setSemHistorico(true);
        if (!r.ok) throw new Error(d.error || `Erro ${r.status}`);
        conversaId.current = d.id;
      })
      .catch((e) => setErro(`A conversa não foi gravada no histórico: ${e instanceof Error ? e.message : e}`));
  }, [rodando, registros]);

  async function abrirHistorico() {
    if (historico) return setHistorico(null);
    try {
      const r = await fetch('/api/ia/conversas');
      const d = await r.json().catch(() => ({}));
      if (d.semTabela) return setSemHistorico(true);
      if (!r.ok) throw new Error(d.error || `Erro ${r.status}`);
      setHistorico(d.conversas || []);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }

  async function carregarConversa(id: number) {
    try {
      const r = await fetch(`/api/ia/conversas/${id}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || `Erro ${r.status}`);
      conversa.current = d.mensagens || [];
      container.current = null;
      conversaId.current = d.id;
      setRegistros(d.registros || []);
      setHistorico(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }

  async function confirmarApagar() {
    const alvo = apagar;
    setApagar(null);
    if (!alvo) return;
    try {
      const r = await fetch(`/api/ia/conversas/${alvo.id}`, { method: 'DELETE' });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erro ${r.status}`);
      setHistorico((h) => h?.filter((c) => c.id !== alvo.id) ?? null);
      if (conversaId.current === alvo.id) novaConversa();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }

  // ---------- Ferramentas (rodam nesta aba) ----------

  function lerTela(): string {
    refs.current.clear();
    const linhas: string[] = [`Endereço: ${location.pathname}`, `Título: ${texto(document.querySelector('header h1, header h2')) || document.title}`];
    const avisos = [...document.querySelectorAll('[role=alert], [role=status], #avisos-no-canto > *')].filter(visivel).map(texto).filter(Boolean);
    if (avisos.length) linhas.push(`Mensagens na tela: ${[...new Set(avisos)].join(' | ')}`);
    const dialogo = [...document.querySelectorAll('[role=dialog], .fixed.inset-0')].filter(visivel).at(-1);
    if (dialogo) linhas.push('Há uma janela aberta por cima da tela: os itens dela vêm primeiro.');
    linhas.push('Itens:');

    const seletor = 'a[href], button, input:not([type=hidden]), select, textarea, [role=option], [role=switch], [role=checkbox], [role=menuitem], tbody tr';
    const todos = [...document.querySelectorAll(seletor)].filter(visivel);
    const ordem = dialogo ? [...todos.filter((e) => dialogo.contains(e)), ...todos.filter((e) => !dialogo.contains(e))] : todos;
    let n = 0;
    let nLinhas = 0;
    for (const el of ordem) {
      if (n >= MAX_ITENS) break;
      let d: string;
      if (el.tagName === 'TR') {
        if (++nLinhas > MAX_LINHAS) continue;
        d = `linha da lista: ${[...el.children].map(texto).filter(Boolean).join(' | ').slice(0, 200)}`;
      } else if (el.tagName === 'SELECT') {
        const s = el as HTMLSelectElement;
        const opcoes = [...s.options].map((o) => o.text.trim()).filter(Boolean);
        d = `select "${rotulo(el)}" = "${s.selectedOptions[0]?.text.trim() ?? ''}" opções: ${opcoes.slice(0, 80).join(' ; ')}${opcoes.length > 80 ? ' ; …' : ''}`;
      } else if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
        const i = el as HTMLInputElement;
        if (i.type === 'checkbox' || i.type === 'radio') d = `${i.type} "${rotulo(el)}" ${i.checked ? 'marcado' : 'desmarcado'}`;
        else d = `campo "${rotulo(el)}" = "${i.value}"`;
      } else if (el.tagName === 'A') {
        d = `link "${texto(el) || dica(el)}" -> ${el.getAttribute('href')}`;
      } else {
        const t = texto(el) || dica(el);
        if (!t) continue; // ícone sem nome: o modelo não teria como saber o que é
        const sw = el.getAttribute('role') === 'switch' || el.getAttribute('aria-checked') !== null;
        d = `${sw ? `chave "${rotulo(el) || t}" ${el.getAttribute('aria-checked') === 'true' ? 'ligada' : 'desligada'}` : `botão "${t}"`}`;
      }
      if ((el as HTMLButtonElement).disabled) d += ' (desativado)';
      const ref = `e${++n}`;
      refs.current.set(ref, el);
      linhas.push(`[${ref}] ${d}`);
    }
    return linhas.join('\n');
  }

  /** Cursor anda até o item e ele pisca, para o usuário ver o que vai acontecer */
  async function apontar(el: Element) {
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    await esperar(250);
    const r = el.getBoundingClientRect();
    const c = cursor.current;
    const h = realce.current;
    if (c) Object.assign(c.style, { opacity: '1', left: `${r.left + Math.min(r.width / 2, 40)}px`, top: `${r.top + r.height / 2}px` });
    await esperar(550);
    if (h) {
      Object.assign(h.style, { left: `${r.left - 3}px`, top: `${r.top - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px`, opacity: '1' });
      setTimeout(() => (h.style.opacity = '0'), 450);
    }
    await esperar(200);
  }


  function pegar(ref: unknown): Element {
    const el = refs.current.get(String(ref));
    if (!el || !el.isConnected) throw new Error(`O item ${ref} não está mais na tela: leia a tela de novo (ler_tela).`);
    return el;
  }

  /** Muda o valor como o navegador faria, para o React ver (setter nativo + evento) */
  function mudarValor(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, v: string, evento: 'input' | 'change') {
    const proto = Object.getPrototypeOf(el);
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, v);
    el.dispatchEvent(new Event(evento, { bubbles: true }));
  }

  async function executar(nome: string, entrada: Record<string, unknown>): Promise<string> {
    if (nome === 'ler_tela') return lerTela();
    if (nome === 'mostrar_tabela') {
      const r = await fetch('/api/ia/sql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'tabela', sql: entrada.sql }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || `Erro ${r.status} na consulta.`);
      if (!Array.isArray(d.linhas)) return String(d.resultado ?? 'ERRO: resposta sem linhas.');
      const titulo = String(entrada.titulo || 'Resultado');
      anotar({ tipo: 'tabela', texto: titulo, linhas: d.linhas, cortado: !!d.cortado });
      return `Tabela "${titulo}" mostrada ao usuário: ${d.linhas.length} linha(s)${d.cortado ? ' (cortada em 200)' : ''}. Primeiras: ${JSON.stringify(d.linhas.slice(0, 5))}`;
    }
    if (nome === 'esquema_banco' || nome === 'consultar_sql') {
      const r = await fetch('/api/ia/sql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: nome === 'esquema_banco' ? 'esquema' : 'consulta', sql: entrada.sql }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || `Erro ${r.status} na consulta.`);
      return String(d.resultado ?? '');
    }

    if (nome === 'ir_para') {
      const tela = String(entrada.tela ?? '');
      const link = [...document.querySelectorAll('aside a[href]')].find((a) => a.getAttribute('href') === tela && visivel(a));
      if (!link) return `A opção ${tela} não está no menu deste usuário.`;
      await apontar(link);
      (link as HTMLElement).click();
      await esperar(900);
      return `Abriu ${tela}. Leia a tela para continuar.`;
    }

    const el = pegar(entrada.ref);
    if (nome === 'clicar') {
      const nomeBotao = texto(el) || dica(el);
      await apontar(el);
      if (EXCLUI.test(nomeBotao) && el.closest('[role=dialog]'))
        return `Este botão ("${nomeBotao}") confirma a exclusão e só o usuário pode clicar nele. NÃO tente de novo: pare aqui e peça para ele conferir e clicar em "${nomeBotao}" no diálogo (ou Cancelar).`;
      (el as HTMLElement).click();
      await esperar(700);
      return `Clicou em "${nomeBotao}". Leia a tela para ver o resultado.`;
    }

    if (nome === 'preencher') {
      const valor = String(entrada.valor ?? '');
      await apontar(el);
      if (el instanceof HTMLSelectElement) {
        const v = valor.trim().toLowerCase();
        const ops = [...el.options];
        const op =
          ops.find((o) => o.value.toLowerCase() === v || o.text.trim().toLowerCase() === v) ??
          ops.find((o) => o.text.trim().toLowerCase().startsWith(v + ' ')) ??
          ops.find((o) => o.text.toLowerCase().includes(v));
        if (!op) return `Opção "${valor}" não existe neste select.`;
        el.focus();
        mudarValor(el, op.value, 'change');
        await esperar(300);
        return `Escolheu "${op.text.trim()}".`;
      }
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        if (el.disabled || el.readOnly) return 'Este campo está bloqueado.';
        el.focus();
        // Digita aos poucos (o usuário vê; listas de busca reagem como se ele digitasse)
        const passo = Math.max(1, Math.ceil(valor.length / 30));
        for (let i = passo; i < valor.length; i += passo) {
          mudarValor(el, valor.slice(0, i), 'input');
          await esperar(30);
        }
        mudarValor(el, valor, 'input');
        await esperar(400);
        return `Campo agora com "${el.value}".`;
      }
      return 'Este item não é um campo: use clicar.';
    }
    return `Ferramenta desconhecida: ${nome}`;
  }

  // ---------- Conversa ----------

  async function enviar() {
    const t = pedido.trim();
    if (!t || rodando) return;
    setPedido('');
    anotar({ tipo: 'usuario', texto: t });
    conversa.current.push({ role: 'user', content: t });
    parar.current = false;
    gravarAoTerminar.current = true;
    setHistorico(null);
    setRodando(true);
    setMinimizado(true);
    try {
      for (let passo = 0; passo < MAX_PASSOS; passo++) {
        const r = await fetch('/api/ia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: conversa.current, container: container.current }) });
        const dados = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(dados.error || 'Falha no assistente IA.');
        const conteudo: Bloco[] = dados.content ?? [];
        conversa.current.push({ role: 'assistant', content: conteudo } as Msg); // volta igual, com os blocos de raciocínio
        if (dados.container) container.current = dados.container;
        // Texto com citação vem em vários blocos seguidos: junta num balão só
        let texto = '';
        const soltarTexto = () => {
          if (texto.trim()) anotar({ tipo: 'ia', texto: texto.trim() });
          texto = '';
        };
        for (const b of conteudo) {
          if (b.type === 'text') {
            texto += b.text;
            continue;
          }
          soltarTexto();
          // Busca e leitura de página rodam na Anthropic: aqui só aparecem no registro
          if (b.type === 'server_tool_use') {
            const i = (b.input ?? {}) as Record<string, unknown>;
            if (b.name === 'web_search') anotar({ tipo: 'acao', texto: `Buscando na internet: ${String(i.query ?? '').slice(0, 80)}` });
            else if (b.name === 'web_fetch') anotar({ tipo: 'acao', texto: `Lendo a página ${String(i.url ?? '').slice(0, 80)}` });
          }
        }
        soltarTexto();

        if (dados.stop_reason === 'pause_turn') continue;
        if (dados.stop_reason === 'refusal') {
          anotar({ tipo: 'erro', texto: 'O assistente não pode fazer este pedido.' });
          break;
        }
        const usos = conteudo.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
        if (dados.stop_reason !== 'tool_use' || !usos.length) break;

        // Todo tool_use precisa de resposta, mesmo interrompido: senão a conversa não continua depois
        const resultados: Anthropic.Beta.BetaToolResultBlockParam[] = [];
        for (const u of usos) {
          if (parar.current) {
            resultados.push({ type: 'tool_result', tool_use_id: u.id, content: 'Interrompido pelo usuário.', is_error: true });
            continue;
          }
          const entrada = (u.input ?? {}) as Record<string, unknown>;
          if (u.name !== 'ler_tela') anotar({ tipo: 'acao', texto: descrever(u.name, entrada) });
          try {
            resultados.push({ type: 'tool_result', tool_use_id: u.id, content: await executar(u.name, entrada) });
          } catch (e) {
            resultados.push({ type: 'tool_result', tool_use_id: u.id, content: e instanceof Error ? e.message : String(e), is_error: true });
          }
        }
        conversa.current.push({ role: 'user', content: resultados });
        if (parar.current) {
          anotar({ tipo: 'erro', texto: 'Parado. Escreva o que fazer em seguida.' });
          break;
        }
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
      // Pedido que falhou sai da conversa (o próximo recomeça dali); resposta pela metade também
      while (conversa.current.length && conversa.current.at(-1)!.role === 'user' && typeof conversa.current.at(-1)!.content === 'string') conversa.current.pop();
    } finally {
      setRodando(false);
      setMinimizado(false);
      if (cursor.current) cursor.current.style.opacity = '0';
    }
  }

  const descrever = (nome: string, e: Record<string, unknown>) => {
    const el = refs.current.get(String(e.ref));
    const alvo = el ? (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' ? rotulo(el) : texto(el) || dica(el)) : '';
    if (nome === 'ir_para') return `Abrindo ${e.tela}`;
    if (nome === 'esquema_banco') return 'Lendo a estrutura do banco';
    if (nome === 'consultar_sql') return 'Consultando o banco';
    if (nome === 'mostrar_tabela') return `Montando a tabela: ${e.titulo}`;
    if (nome === 'clicar') return `Clicando em "${alvo.slice(0, 60)}"`;
    if (nome === 'preencher') return `${alvo || 'Campo'}: ${String(e.valor).slice(0, 80)}`;
    return nome;
  };

  function novaConversa() {
    conversa.current = [];
    conversaId.current = null;
    container.current = null;
    setRegistros([]);
    setHistorico(null);
  }

  const COR: Record<Registro['tipo'], string> = {
    usuario: 'self-end bg-blue-600 text-white',
    ia: 'self-start bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-100',
    acao: 'self-start text-[11px] text-stone-500 dark:text-stone-400 px-0 py-0',
    erro: 'self-start bg-amber-50 dark:bg-amber-950 text-amber-800 dark:text-amber-300',
    tabela: '',
  };

  return (
    <>
      {minimizado && (
        <div
          data-ia-ignorar
          className="fixed z-[45] bottom-10 left-[calc(var(--larg-menu,0px)+1rem)] max-w-[min(24rem,calc(100vw-2rem))] h-10 pl-3 pr-1 flex items-center gap-2 rounded-full border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 shadow-xl text-xs"
        >
          {rodando ? <Loader2 className="w-4 h-4 shrink-0 animate-spin text-violet-600" /> : <Sparkles className="w-4 h-4 shrink-0 text-violet-600" />}
          <span className="truncate text-stone-600 dark:text-stone-300">
            {rodando ? registros.filter((r) => r.tipo === 'acao').at(-1)?.texto || 'trabalhando…' : 'Assistente IA'}
          </span>
          {rodando && (
            <button type="button" onClick={() => (parar.current = true)} title="Parar o assistente depois do passo atual" className="p-1.5 rounded-full text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer">
              <Square className="w-3.5 h-3.5" />
            </button>
          )}
          <button type="button" onClick={() => setMinimizado(false)} title="Abrir o assistente" className="p-1.5 rounded-full text-stone-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer">
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      <div
        data-ia-ignorar
        style={minimizado ? { display: "none" } : undefined}
        // Abaixo dos diálogos (z-50/60): a confirmação do assistente e as janelas da tela ficam por cima
        className={`fixed z-[45] left-[calc(var(--larg-menu,0px)+1rem)] ${grande ? 'top-4 bottom-10 right-4' : 'bottom-10 w-[min(24rem,calc(100vw-2rem))] h-[min(30rem,calc(100vh-6rem))]'} flex flex-col rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 shadow-2xl`}
      >
        <div className="h-11 shrink-0 px-3 flex items-center justify-between border-b border-stone-200 dark:border-stone-800">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-800 dark:text-stone-100">
            <Sparkles className="w-4 h-4 text-violet-600" /> Assistente IA
            <span className="text-[10px] font-medium text-stone-400">protótipo</span>
          </div>
          <div className="flex items-center gap-1">
            {!semHistorico && (
              <button
                type="button"
                onClick={abrirHistorico}
                disabled={rodando}
                title={historico ? 'Voltar à conversa' : 'Histórico'}
                className={`p-1.5 rounded-lg hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-40 cursor-pointer ${historico ? 'text-blue-600' : 'text-stone-400'}`}
              >
                <History className="w-4 h-4" />
              </button>
            )}
            <button type="button" onClick={novaConversa} disabled={rodando} title="Nova conversa" className="p-1.5 rounded-lg text-stone-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-40 cursor-pointer">
              <Eraser className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => setGrande((g) => !g)} title={grande ? 'Restaurar' : 'Maximizar'} className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer">
              {grande ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button type="button" onClick={() => setMinimizado(true)} title="Minimizar" className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer">
              <Minus className="w-4 h-4" />
            </button>
            <button type="button" onClick={onFechar} title="Fechar o assistente" className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        {historico && (
          <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col text-xs">
            <div className="px-1 pb-2 text-[10px] font-semibold uppercase tracking-wider text-stone-400">Conversas anteriores</div>
            {!historico.length && <div className="px-1 text-stone-500">Nenhuma conversa gravada.</div>}
            {historico.map((c) => (
              <div
                key={c.id}
                role="button"
                tabIndex={0}
                onClick={() => carregarConversa(c.id)}
                onKeyDown={(e) => e.key === 'Enter' && carregarConversa(c.id)}
                className={`group flex items-center gap-2 px-2 py-2 rounded-lg cursor-pointer hover:bg-stone-100 dark:hover:bg-stone-800 ${conversaId.current === c.id ? 'bg-blue-50 dark:bg-blue-950/40' : ''}`}
              >
                <div className="flex-1 min-w-0">
                  <div className="truncate text-stone-800 dark:text-stone-100">{c.titulo}</div>
                  <div className="text-[10px] text-stone-400">{new Date(c.atualizado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setApagar({ id: c.id, titulo: c.titulo });
                  }}
                  title="Excluir conversa"
                  className="p-1 rounded-md text-stone-300 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-2 text-xs" style={historico ? { display: 'none' } : undefined}>
          {!registros.length && (
            <div className="text-stone-500 dark:text-stone-400 leading-relaxed">
              Escreva o que você quer fazer nesta tela. Ex.: <i>"cadastre a marca Tramontina"</i> ou <i>"abra os grupos tributários e mostre quais usam CSOSN 400"</i>.
              O assistente faz na tela; numa exclusão, ele para no diálogo de confirmação para você confirmar.
            </div>
          )}
          {registros.map((r, i) =>
            r.tipo === 'tabela' ? (
              <TabelaIA key={i} titulo={r.texto} linhas={r.linhas} cortado={r.cortado} grande={grande} />
            ) : (
              <div key={i} className={`max-w-[90%] rounded-xl px-3 py-2 whitespace-pre-wrap ${COR[r.tipo]}`}>
                {r.tipo === 'acao' ? `→ ${r.texto}` : negrito(r.texto)}
              </div>
            ),
          )}
          {rodando && (
            <div className="self-start flex items-center gap-1.5 text-[11px] text-stone-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> trabalhando…
            </div>
          )}
          <div ref={fim} />
        </div>
        <div className="p-2 border-t border-stone-200 dark:border-stone-800 flex items-end gap-2">
          <textarea
            value={pedido}
            onChange={(e) => setPedido(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                enviar();
              }
            }}
            ref={campo}
            rows={2}
            placeholder="O que você quer fazer?"
            className={`${INPUT_CLASS} flex-1 resize-none text-xs`}
          />
          {rodando ? (
            <button type="button" onClick={() => (parar.current = true)} title="Parar o assistente depois do passo atual" className="h-9 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white cursor-pointer">
              <Square className="w-4 h-4" />
            </button>
          ) : (
            <button type="button" onClick={enviar} disabled={!pedido.trim()} title="Enviar (Enter)" className="h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white cursor-pointer">
              <Send className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Cursor do assistente e realce do item: só visuais, não pegam clique */}
      <div ref={cursor} data-ia-ignorar className="fixed z-[90] pointer-events-none opacity-0 transition-[left,top,opacity] duration-500 ease-out" style={{ left: '50%', top: '50%' }}>
        <svg width="22" height="22" viewBox="0 0 24 24" className="drop-shadow-md">
          <path d="M4 2l16 9.5-7 1.5-3.5 6.5z" fill="#7c3aed" stroke="white" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      </div>
      <div ref={realce} data-ia-ignorar className="fixed z-[89] pointer-events-none rounded-lg ring-2 ring-violet-500 bg-violet-500/10 opacity-0 transition-opacity duration-300" />

      {apagar && (
        <ConfirmDialog
          titulo="Excluir conversa"
          mensagem={<>Excluir a conversa <b>"{apagar.titulo}"</b> do histórico? Não dá para desfazer.</>}
          confirmar="Excluir"
          tom="perigo"
          onConfirmar={confirmarApagar}
          onCancelar={() => setApagar(null)}
        />
      )}
      {erro && <AvisoErro mensagem={erro} onFechar={() => setErro('')} />}
    </>
  );
};
