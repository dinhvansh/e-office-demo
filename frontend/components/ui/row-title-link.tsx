import Link from "next/link";

export function RowTitleLink({ href, title }: { href: string; title: string }) {
  return (
    <Link href={href} prefetch={false}
      className="rounded-sm font-semibold hover:text-blue-700 hover:underline focus-visible:ring-2 focus-visible:ring-blue-500"
      onKeyDown={event => {
        if (event.key !== " ") return;
        event.preventDefault();
        if (!event.repeat) event.currentTarget.click();
      }}>
      {title}
    </Link>
  );
}
