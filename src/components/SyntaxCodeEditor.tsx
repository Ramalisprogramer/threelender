import React, { useMemo, useRef } from 'react';

export type CodeTokenKind =
  | 'comment'
  | 'string'
  | 'keyword'
  | 'builtin'
  | 'type'
  | 'number'
  | 'property'
  | 'operator'
  | 'plain';

export interface CodeToken {
  kind: CodeTokenKind;
  value: string;
}

const JS_KEYWORDS = new Set([
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'default',
  'delete',
  'do',
  'else',
  'false',
  'finally',
  'for',
  'function',
  'if',
  'in',
  'instanceof',
  'let',
  'new',
  'null',
  'of',
  'return',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'undefined',
  'var',
  'void',
  'while',
]);

const BUILTINS = new Set([
  'THREE',
  'scene',
  'group',
  'Math',
  'Array',
  'Object',
  'Number',
  'String',
  'Boolean',
  'Float32Array',
  'Uint16Array',
  'Uint32Array',
  'Int32Array',
  'Map',
  'Set',
  'JSON',
  'Date',
]);

const TOKEN_CLASSES: Record<CodeTokenKind, string> = {
  comment: 'text-[#6c7686] italic',
  string: 'text-[#98c379]',
  keyword: 'text-[#d183e8]',
  builtin: 'text-[#e87a2e]',
  type: 'text-[#e5c07b]',
  number: 'text-[#e59b55]',
  property: 'text-[#61afef]',
  operator: 'text-[#9aa3b2]',
  plain: 'text-[#e2e6ee]',
};

/**
 * Pure zero-dependency tokenizer for JavaScript / Three.js editor syntax highlighting.
 */
export function tokenizeJsCode(code: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  const len = code.length;
  let i = 0;
  let prevNonSpace = '';

  const push = (kind: CodeTokenKind, value: string) => {
    if (!value) return;
    tokens.push({ kind, value });
    if (kind !== 'comment' && value.trim()) {
      prevNonSpace = value.trim();
    }
  };

  while (i < len) {
    const ch = code[i];
    const next = code[i + 1];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      let j = i + 1;
      while (j < len && (code[j] === ' ' || code[j] === '\t' || code[j] === '\n' || code[j] === '\r')) {
        j++;
      }
      tokens.push({ kind: 'plain', value: code.slice(i, j) });
      i = j;
      continue;
    }

    // Line comment
    if (ch === '/' && next === '/') {
      let j = i + 2;
      while (j < len && code[j] !== '\n') j++;
      push('comment', code.slice(i, j));
      i = j;
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      let j = i + 2;
      while (j < len && !(code[j] === '*' && code[j + 1] === '/')) j++;
      j = Math.min(len, j + 2);
      push('comment', code.slice(i, j));
      i = j;
      continue;
    }

    // String / Template literal
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      let j = i + 1;
      while (j < len) {
        if (code[j] === '\\') {
          j += 2;
          continue;
        }
        if (code[j] === quote) {
          j++;
          break;
        }
        j++;
      }
      push('string', code.slice(i, j));
      i = j;
      continue;
    }

    // Number (hex, binary, octal, decimal, float, scientific)
    if (
      (ch >= '0' && ch <= '9') ||
      (ch === '.' && next >= '0' && next <= '9')
    ) {
      let j = i;
      if (ch === '0' && (next === 'x' || next === 'X')) {
        j += 2;
        while (j < len && /[0-9a-fA-F]/.test(code[j])) j++;
      } else {
        while (j < len && ((code[j] >= '0' && code[j] <= '9') || code[j] === '.')) j++;
        if (j < len && (code[j] === 'e' || code[j] === 'E')) {
          j++;
          if (j < len && (code[j] === '+' || code[j] === '-')) j++;
          while (j < len && code[j] >= '0' && code[j] <= '9') j++;
        }
      }
      push('number', code.slice(i, j));
      i = j;
      continue;
    }

    // Identifier / Keyword / Builtin / Type / Property
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[A-Za-z0-9_$]/.test(code[j])) j++;
      const word = code.slice(i, j);

      if (JS_KEYWORDS.has(word)) {
        push('keyword', word);
      } else if (BUILTINS.has(word)) {
        push('builtin', word);
      } else if (prevNonSpace === 'new' || /^[A-Z][A-Za-z0-9_]*$/.test(word)) {
        push('type', word);
      } else if (prevNonSpace === '.') {
        push('property', word);
      } else {
        // Peek ahead for function call like foo(
        let k = j;
        while (k < len && (code[k] === ' ' || code[k] === '\t')) k++;
        if (code[k] === '(') {
          push('property', word);
        } else {
          push('plain', word);
        }
      }
      i = j;
      continue;
    }

    // Operators / punctuation
    push('operator', ch);
    i++;
  }

  return tokens;
}

interface SyntaxCodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  onRun?: () => void;
  ariaLabel?: string;
}

export const SyntaxCodeEditor: React.FC<SyntaxCodeEditorProps> = ({
  value,
  onChange,
  onRun,
  ariaLabel = 'Three.js code editor',
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const tokens = useMemo(() => tokenizeJsCode(value), [value]);
  const lineCount = useMemo(() => value.split('\n').length, [value]);

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      onRun?.();
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${value.slice(0, start)}  ${value.slice(end)}`;
      onChange(next);
      window.requestAnimationFrame(() => {
        if (document.activeElement === target) {
          target.selectionStart = target.selectionEnd = start + 2;
        }
      });
      return;
    }

    if (e.key === 'Enter') {
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const lineStart = start > 0 ? value.lastIndexOf('\n', start - 1) + 1 : 0;
      const currentLine = value.slice(lineStart, start);
      const indentMatch = currentLine.match(/^\s*/);
      let indent = indentMatch ? indentMatch[0] : '';
      const trimmedEnd = currentLine.trimEnd();
      if (trimmedEnd.endsWith('{') || trimmedEnd.endsWith('(') || trimmedEnd.endsWith('[')) {
        indent += '  ';
      }
      if (indent.length > 0) {
        e.preventDefault();
        const next = `${value.slice(0, start)}\n${indent}${value.slice(end)}`;
        onChange(next);
        window.requestAnimationFrame(() => {
          if (document.activeElement === target) {
            target.selectionStart = target.selectionEnd = start + 1 + indent.length;
          }
        });
      }
    }
  };

  return (
    <div className="relative flex flex-1 min-h-0 overflow-hidden bg-[#111317] font-mono text-[12px] leading-5">
      {/* Line numbers gutter */}
      <div
        ref={gutterRef}
        aria-hidden="true"
        className="w-10 shrink-0 overflow-hidden border-r border-[#242830] bg-[#14171d] pt-3 pb-6 pr-2 text-right text-[11px] leading-5 text-[#586170] select-none"
      >
        {Array.from({ length: lineCount }, (_, idx) => (
          <div key={idx}>{idx + 1}</div>
        ))}
      </div>

      {/* Synchronized Highlight Overlay + Transparent Textarea */}
      <div className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
        <pre
          ref={preRef}
          aria-hidden="true"
          className="pointer-events-none m-0 h-full w-full overflow-hidden whitespace-pre pt-3 pl-3 pr-6 pb-6 font-mono text-[12px] leading-5 [tab-size:2]"
        >
          <code>
            {tokens.map((tok, idx) => (
              <span key={idx} className={TOKEN_CLASSES[tok.kind]}>
                {tok.value}
              </span>
            ))}
            {value.endsWith('\n') ? '\n' : ''}
          </code>
        </pre>

        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onScroll={syncScroll}
          onKeyDown={handleKeyDown}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          wrap="off"
          aria-label={ariaLabel}
          className="absolute inset-0 m-0 h-full w-full resize-none overflow-auto whitespace-pre bg-transparent pt-3 pl-3 pr-6 pb-6 font-mono text-[12px] leading-5 text-transparent caret-[#e87a2e] outline-none studio-scroll selection:bg-[#e87a2e]/30 [tab-size:2]"
        />
      </div>
    </div>
  );
};
