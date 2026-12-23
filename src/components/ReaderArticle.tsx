"use client";

import type { ReactNode } from "react";
import type { Block, ReaderNode } from "@/lib/types";
import { useI18n } from "@/components/LanguageProvider";

type Props = {
  nodes: ReaderNode[];
  blocks: Block[];
  title: string;
  focusedBlockId?: string | null;
  renderBlock: (block: Block) => ReactNode;
};

export function ReaderArticle({ nodes, blocks, title, focusedBlockId, renderBlock }: Props) {
  const { t } = useI18n();
  const byId = new Map(blocks.map((block) => [block.id, block]));
  let skippedTitle = false;

  return (
    <div className="font-serif text-neutral-900 dark:text-neutral-100">
      {nodes.map((node, index) => {
        if (!skippedTitle && node.type === "heading") {
          const heading = byId.get(node.blockId);
          if (heading && heading.text.trim() === title.trim()) {
            skippedTitle = true;
            return null;
          }
        }
        if (node.type === "heading") {
          const block = byId.get(node.blockId);
          if (!block) return null;
          const Tag = node.level <= 2 ? "h2" : "h3";
          return (
            <Tag key={`${node.blockId}-${index}`} id={`block-${node.blockId}`} className={node.level <= 2 ? "mb-3 mt-8 text-2xl font-bold" : "mb-2 mt-6 text-xl font-semibold"}>
              {renderBlock(block)}
            </Tag>
          );
        }
        if (node.type === "paragraph") {
          const block = byId.get(node.blockId);
          if (!block) return null;
          return (
            <p key={`${node.blockId}-${index}`} id={`block-${node.blockId}`} className="mb-5 leading-relaxed">
              {renderBlock(block)}
            </p>
          );
        }
        if (node.type === "quote") {
          const block = byId.get(node.blockId);
          if (!block) return null;
          return (
            <blockquote key={`${node.blockId}-${index}`} id={`block-${node.blockId}`} className="mb-5 border-l-2 border-neutral-300 pl-4 italic dark:border-neutral-600">
              {renderBlock(block)}
            </blockquote>
          );
        }
        if (node.type === "code") {
          const block = byId.get(node.blockId);
          if (!block) return null;
          return (
            <pre key={`${node.blockId}-${index}`} id={`block-${node.blockId}`} className="mb-5 overflow-x-auto rounded-lg bg-neutral-100 p-3 font-mono text-sm leading-relaxed whitespace-pre-wrap dark:bg-neutral-900">
              {renderBlock(block)}
            </pre>
          );
        }
        if (node.type === "list") {
          const Tag = node.ordered ? "ol" : "ul";
          return (
            <Tag key={`list-${index}`} className={`mb-5 space-y-1 pl-6 ${node.ordered ? "list-decimal" : "list-disc"}`}>
              {node.items.map((item) => {
                const block = byId.get(item.blockId);
                if (!block) return null;
                return (
                  <li key={item.blockId} id={`block-${item.blockId}`} className="leading-relaxed">
                    {renderBlock(block)}
                  </li>
                );
              })}
            </Tag>
          );
        }
        if (node.type === "table") {
          return (
            <div key={`${node.blockId}-${index}`} id={`block-${node.blockId}`} data-focus={focusedBlockId === node.blockId ? "" : undefined} className="mb-5 overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <tbody>
                  {node.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex} className="border border-neutral-200 px-2 py-1 align-top dark:border-neutral-700">{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (node.type === "image") {
          return (
            <figure key={`${node.src}-${index}`} className="mb-5">
              {/* Local media is served by our own API. Remote video stays on the host. */}
              <img src={node.src} alt={node.alt} className="h-auto max-w-full" />
              {node.alt && <figcaption className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">{node.alt}</figcaption>}
            </figure>
          );
        }
        if (node.type === "audio") {
          return (
            <figure key={`audio-${node.title}-${index}`} className="mb-5 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-700">
              <div className="flex gap-4 p-3">
                {node.poster ? <img src={node.poster} alt="" className="h-24 w-40 shrink-0 rounded-md object-cover" /> : null}
                <div className="min-w-0 font-sans">
                  {node.title ? <div className="text-base font-semibold">{node.title}</div> : null}
                  {node.duration ? <div className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">{node.duration}</div> : null}
                </div>
              </div>
              {node.kind === "file" && node.src ? <audio className="w-full px-3 pb-3" controls src={node.src} /> : null}
              {node.kind === "embed" && node.src ? (
                <iframe className="h-48 w-full" src={node.src} title={node.title || t("audio")} allow="encrypted-media; picture-in-picture" />
              ) : null}
            </figure>
          );
        }
        if (node.type === "video" && node.kind === "youtube") {
          return (
            <iframe
              key={`${node.src}-${index}`}
              className="mb-5 aspect-video w-full"
              src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(node.src)}`}
              title={t("video")}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          );
        }
        if (node.type === "video" && node.kind === "vimeo") {
          return (
            <iframe
              key={`${node.src}-${index}`}
              className="mb-5 aspect-video w-full"
              src={`https://player.vimeo.com/video/${encodeURIComponent(node.src)}`}
              title={t("video")}
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
            />
          );
        }
        if (node.type === "video") {
          return <video key={`${node.src}-${index}`} className="mb-5 w-full" controls src={node.src} />;
        }
        return null;
      })}
    </div>
  );
}
