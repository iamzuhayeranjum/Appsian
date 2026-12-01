import React from 'react';

function sanitizeLinkUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  if (trimmed.startsWith('#')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    ) {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let remaining = text;
  let idx = 0;

  // Matches: [text](url), `code`, **bold**, __bold__, ~~strike~~, *italic*, _italic_
  const tokenRegex =
    /(\[([^\]]+)\]\(([^)\s]+(?:\([^)]*\))?[^)\s]*)\)|`([^`]+)`|\*\*(.+?)\*\*|(?<![a-zA-Z0-9])__(.+?)__(?![a-zA-Z0-9])|~~(.+?)~~|\*([^*]+?)\*|(?<![a-zA-Z0-9])_([^_]+?)_(?![a-zA-Z0-9]))/;

  while (remaining.length > 0) {
    const match = tokenRegex.exec(remaining);
    if (!match) {
      nodes.push(remaining);
      break;
    }

    if (match.index > 0) {
      nodes.push(remaining.slice(0, match.index));
    }

    const key = `${keyPrefix}-${idx++}`;
    if (match[2] !== undefined && match[3] !== undefined) {
      const safeHref = sanitizeLinkUrl(match[3]);
      if (safeHref) {
        const isExternal = safeHref.startsWith('http://') || safeHref.startsWith('https://');
        nodes.push(
          <a
            key={key}
            href={safeHref}
            target={isExternal ? '_blank' : undefined}
            rel={isExternal ? 'noopener noreferrer' : undefined}
            className="text-[#3555F0] font-medium underline decoration-[#3555F0]/40 underline-offset-2 hover:decoration-[#3555F0]"
          >
            {renderInlineMarkdown(match[2], `${key}-a`)}
          </a>
        );
      } else {
        nodes.push(match[2]);
      }
    } else if (match[4] !== undefined) {
      nodes.push(
        <code
          key={key}
          className="px-1.5 py-0.5 rounded-[5px] bg-[#F3F4F6] text-[#111827] text-[13.5px] font-mono"
        >
          {match[4]}
        </code>
      );
    } else if (match[5] !== undefined || match[6] !== undefined) {
      const inner = match[5] !== undefined ? match[5] : match[6];
      nodes.push(
        <strong key={key} className="font-semibold text-[#111827]">
          {renderInlineMarkdown(inner, `${key}-b`)}
        </strong>
      );
    } else if (match[7] !== undefined) {
      nodes.push(
        <del key={key} className="text-[#6B7280]">
          {renderInlineMarkdown(match[7], `${key}-d`)}
        </del>
      );
    } else if (match[8] !== undefined || match[9] !== undefined) {
      const inner = match[8] !== undefined ? match[8] : match[9];
      nodes.push(
        <em key={key} className="italic">
          {renderInlineMarkdown(inner, `${key}-i`)}
        </em>
      );
    }

    remaining = remaining.slice(match.index + match[0].length);
  }

  return nodes;
}

export const MarkdownContent: React.FC<{ content: string }> = ({ content }) => {
  const normalized = String(content || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return null;

  const lines = normalized.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  const isHeading = (line: string) => /^#{1,4}\s+/.test(line);
  const isUnorderedItem = (line: string) => /^\s*[-*•]\s+/.test(line);
  const isOrderedItem = (line: string) => /^\s*\d+[.)]\s+/.test(line);
  const isBlockquote = (line: string) => /^\s*>\s?/.test(line);
  const isHr = (line: string) => /^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line);
  const isFence = (line: string) => /^\s*```/.test(line);

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (isFence(line)) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !isFence(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && isFence(lines[i])) i += 1;
      blocks.push(
        <pre
          key={`blk-${blockKey++}`}
          className="my-4 p-4 rounded-[12px] bg-[#0F172A] text-[#E2E8F0] text-[13px] leading-relaxed font-mono overflow-x-auto"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Horizontal rule
    if (isHr(line)) {
      blocks.push(
        <hr key={`blk-${blockKey++}`} className="my-5 border-t border-black/[0.08]" />
      );
      i += 1;
      continue;
    }

    // Headings (# to ####)
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const text = hMatch[2].replace(/\s+#+\s*$/, '').trim();
      const key = `blk-${blockKey++}`;
      if (level === 1) {
        blocks.push(
          <h2
            key={key}
            className="text-[23px] sm:text-[26px] font-semibold tracking-tight text-[#111827] leading-snug mt-7 first:mt-0 mb-3"
          >
            {renderInlineMarkdown(text, key)}
          </h2>
        );
      } else if (level === 2) {
        blocks.push(
          <h2
            key={key}
            className="text-[20px] sm:text-[22px] font-semibold tracking-tight text-[#111827] leading-snug mt-7 first:mt-0 mb-2.5"
          >
            {renderInlineMarkdown(text, key)}
          </h2>
        );
      } else if (level === 3) {
        blocks.push(
          <h3
            key={key}
            className="text-[17px] font-semibold tracking-tight text-[#111827] leading-snug mt-6 first:mt-0 mb-2"
          >
            {renderInlineMarkdown(text, key)}
          </h3>
        );
      } else {
        blocks.push(
          <h4
            key={key}
            className="text-[15.5px] font-semibold text-[#111827] leading-snug mt-5 first:mt-0 mb-1.5"
          >
            {renderInlineMarkdown(text, key)}
          </h4>
        );
      }
      i += 1;
      continue;
    }

    // Blockquote
    if (isBlockquote(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && isBlockquote(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      const key = `blk-${blockKey++}`;
      blocks.push(
        <blockquote
          key={key}
          className="my-4 border-l-[3px] border-[#3555F0]/40 pl-4 py-0.5 text-[15px] text-[#4B5563] leading-[1.7]"
        >
          {renderInlineMarkdown(quoteLines.join(' '), key)}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (isUnorderedItem(line)) {
      const items: string[] = [];
      while (i < lines.length && isUnorderedItem(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, '').trim());
        i += 1;
      }
      const key = `blk-${blockKey++}`;
      blocks.push(
        <ul key={key} className="my-3.5 space-y-2.5 text-[15px] text-[#374151] leading-[1.68]">
          {items.map((item, idx) => (
            <li key={`${key}-li-${idx}`} className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full bg-[#3555F0] mt-[10px] shrink-0"
              />
              <span className="min-w-0 flex-1">
                {renderInlineMarkdown(item, `${key}-li-${idx}`)}
              </span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (isOrderedItem(line)) {
      const items: string[] = [];
      while (i < lines.length && isOrderedItem(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, '').trim());
        i += 1;
      }
      const key = `blk-${blockKey++}`;
      blocks.push(
        <ol
          key={key}
          className="my-3.5 list-decimal pl-5 space-y-2 text-[15px] text-[#374151] leading-[1.68] marker:text-[#3555F0] marker:font-semibold"
        >
          {items.map((item, idx) => (
            <li key={`${key}-ol-${idx}`} className="pl-1">
              {renderInlineMarkdown(item, `${key}-ol-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Standard paragraph (collect consecutive normal lines until blank or block starter)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !isHeading(lines[i]) &&
      !isUnorderedItem(lines[i]) &&
      !isOrderedItem(lines[i]) &&
      !isBlockquote(lines[i]) &&
      !isHr(lines[i]) &&
      !isFence(lines[i])
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }

    if (paraLines.length > 0) {
      const key = `blk-${blockKey++}`;
      blocks.push(
        <p key={key} className="my-3.5 first:mt-0 last:mb-0 text-[15px] text-[#374151] leading-[1.7]">
          {paraLines.map((pLine, idx) => (
            <React.Fragment key={`${key}-ln-${idx}`}>
              {idx > 0 && ' '}
              {renderInlineMarkdown(pLine, `${key}-ln-${idx}`)}
            </React.Fragment>
          ))}
        </p>
      );
    }
  }

  return <div className="space-y-1">{blocks}</div>;
};
