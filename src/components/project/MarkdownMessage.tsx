'use client';

import ReactMarkdown from 'react-markdown';

interface MarkdownMessageProps {
  content: string;
}

export function MarkdownMessage({ content }: MarkdownMessageProps) {
  return (
    <div className="space-y-3 text-[14.5px] leading-relaxed text-[var(--text-main)]">
      <ReactMarkdown
        components={{
          h1: ({ children }) => (
            <h3 className="text-[17px] font-semibold tracking-tight text-[var(--text-main)] pt-1">
              {children}
            </h3>
          ),
          h2: ({ children }) => (
            <h3 className="text-[16px] font-semibold tracking-tight text-[var(--text-main)] pt-1">
              {children}
            </h3>
          ),
          h3: ({ children }) => (
            <h4 className="text-[15px] font-semibold tracking-tight text-[var(--text-main)] pt-1">
              {children}
            </h4>
          ),
          p: ({ children }) => <p className="leading-relaxed">{children}</p>,
          strong: ({ children }) => (
            <strong className="font-semibold text-[var(--text-main)]">
              {children}
            </strong>
          ),
          em: ({ children }) => <em className="italic">{children}</em>,
          ul: ({ children }) => (
            <ul className="list-disc space-y-1.5 pl-5 marker:text-indigo-500">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal space-y-1.5 pl-5 marker:font-medium marker:text-indigo-500">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-indigo-500/60 pl-3.5 text-muted italic">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="border-[var(--border-subtle)] my-2" />,
          code: ({ children }) => (
            <code className="rounded-md bg-[var(--bg-card)] px-1.5 py-0.5 font-mono text-[12.5px] text-indigo-600 dark:text-indigo-300 border border-[var(--border-subtle)]">
              {children}
            </code>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-indigo-500 underline underline-offset-2"
            >
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
