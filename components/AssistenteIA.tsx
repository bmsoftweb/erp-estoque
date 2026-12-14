import React, { useEffect, useRef, useState } from 'react';
import type Anthropic from '@anthropic-ai/sdk';
import { Eraser, Loader2, Maximize2, Minus, Send, Sparkles, Square, X } from 'lucide-react';
import { INPUT_CLASS } from './FormCrm';
import { AvisoErro } from './AvisoErro';

/**
 * Assistente IA (protótipo): o usuário escreve o que quer e o Claude faz na tela, com um cursor mostrando cada passo.
 * A conversa fica aqui; cada passo vai ao /api/ia (server/ia.ts), que devolve o que o modelo quer fazer
 * (ler_tela, clicar, preencher, ir_para). As ações rodam no DOM desta aba, como se o usuário clicasse:
 * valem as mesmas telas, validações e permissões. Botão que grava pede a confirmação do usuário antes.
 */

type Msg = Anthropic.Beta.BetaMessageParam;
type Bloco = Anthropic.Beta.BetaContentBlock;
type Registro = { tipo: 'usuario' | 'ia' | 'acao' | 'erro'; texto: string };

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

export const AssistenteIA: React.FC<{ onFechar: () => void }> = ({ onFechar }) => {
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [pedido, setPedido] = useState('');
  const [rodando, setRodando] = useState(false);
  // Minimizado enquanto trabalha (a tela fica livre para ver o que ele faz); volta aberto ao terminar
  const [minimizado, setMinimizado] = useState(false);
  const [erro, setErro] = useState('');
  const conversa = useRef<Msg[]>([]);
  const refs = useRef(new Map<string, Element>());
  const parar = useRef(false);
  const fim = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const realce = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fim.current?.scrollIntoView({ block: 'end' });
  }, [registros]);
  const anotar = (r: Registro) => setRegistros((l) => [...l, r]);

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
    setRodando(true);
    setMinimizado(true);
    try {
      for (let passo = 0; passo < MAX_PASSOS; passo++) {
        const r = await fetch('/api/ia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: conversa.current }) });
        const dados = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(dados.error || 'Falha no assistente IA.');
        const conteudo: Bloco[] = dados.content ?? [];
        conversa.current.push({ role: 'assistant', content: conteudo } as Msg); // volta igual, com os blocos de raciocínio
        for (const b of conteudo) if (b.type === 'text' && b.text.trim()) anotar({ tipo: 'ia', texto: b.text.trim() });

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
    if (nome === 'clicar') return `Clicando em "${alvo.slice(0, 60)}"`;
    if (nome === 'preencher') return `${alvo || 'Campo'}: ${String(e.valor).slice(0, 80)}`;
    return nome;
  };

  const novaConversa = () => {
    conversa.current = [];
    setRegistros([]);
  };

  const COR: Record<Registro['tipo'], string> = {
    usuario: 'self-end bg-blue-600 text-white',
    ia: 'self-start bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-100',
    acao: 'self-start text-[11px] text-stone-500 dark:text-stone-400 px-0 py-0',
    erro: 'self-start bg-amber-50 dark:bg-amber-950 text-amber-800 dark:text-amber-300',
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
        className="fixed z-[45] bottom-10 left-[calc(var(--larg-menu,0px)+1rem)] w-[min(24rem,calc(100vw-2rem))] h-[min(30rem,calc(100vh-6rem))] flex flex-col rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 shadow-2xl"
      >
        <div className="h-11 shrink-0 px-3 flex items-center justify-between border-b border-stone-200 dark:border-stone-800">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-800 dark:text-stone-100">
            <Sparkles className="w-4 h-4 text-violet-600" /> Assistente IA
            <span className="text-[10px] font-medium text-stone-400">protótipo</span>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={novaConversa} disabled={rodando} title="Nova conversa" className="p-1.5 rounded-lg text-stone-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-40 cursor-pointer">
              <Eraser className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => setMinimizado(true)} title="Minimizar" className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer">
              <Minus className="w-4 h-4" />
            </button>
            <button type="button" onClick={onFechar} title="Fechar o assistente" className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-2 text-xs">
          {!registros.length && (
            <div className="text-stone-500 dark:text-stone-400 leading-relaxed">
              Escreva o que você quer fazer nesta tela. Ex.: <i>"cadastre a marca Tramontina"</i> ou <i>"abra os grupos tributários e mostre quais usam CSOSN 400"</i>.
              O assistente faz na tela e pede sua confirmação antes de gravar.
            </div>
          )}
          {registros.map((r, i) => (
            <div key={i} className={`max-w-[90%] rounded-xl px-3 py-2 whitespace-pre-wrap ${COR[r.tipo]}`}>
              {r.tipo === 'acao' ? `→ ${r.texto}` : negrito(r.texto)}
            </div>
          ))}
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
            rows={2}
            autoFocus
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

      {erro && <AvisoErro mensagem={erro} onFechar={() => setErro('')} />}
    </>
  );
};
