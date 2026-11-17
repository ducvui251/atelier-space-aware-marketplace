"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { entryActions, preloadImage } from "@/lib/entry/entry-store";

/**
 * A link that walks the visitor straight into an exhibition room: it starts the walk-in picture from the card's image box and
 * goes to the room (?enter=1), the same way the home door does. Modified clicks (new tab, middle button) behave as an ordinary link.
 */
export function EnterExhibitionLink({ slug, title, imageUrl, count, className, children, ...rest }: Omit<React.ComponentProps<typeof Link>, "href" | "onClick"> & { slug: string; title: string; imageUrl: string; count?: number }) {
  const router = useRouter();
  const href = `/exhibitions/${encodeURIComponent(slug)}?enter=1`;
  return (
    <Link
      {...rest}
      href={href}
      className={className}
      onPointerEnter={() => preloadImage(imageUrl)}
      onFocus={() => preloadImage(imageUrl)}
      onTouchStart={() => preloadImage(imageUrl)}
      onClick={(event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const frame = event.currentTarget.closest("[data-entry-card]")?.querySelector<HTMLElement>("[data-entry-image]");
        const box = frame?.getBoundingClientRect();
        entryActions.begin({ href, title, imageUrl, count, placeholderUrl: frame?.querySelector("img")?.currentSrc || undefined, from: box ? { left: box.left, top: box.top, width: box.width, height: box.height } : null });
        router.prefetch(href);
        router.push(href);
      }}
    >
      {children}
    </Link>
  );
}
