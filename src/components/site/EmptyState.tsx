export function EmptyState({ title, note }: { title: string; note: string }) {
  return (
    <section className="mx-auto mt-24 flex max-w-[30rem] flex-col items-center gap-3 px-3 text-center">
      <span aria-hidden className="h-px w-16 bg-hair" />
      <p className="font-serif text-[15px] tracking-[0.08em] text-bone">{title}</p>
      <p className="text-[12px] leading-relaxed text-bone-dim">{note}</p>
      <span aria-hidden className="h-px w-16 bg-hair" />
    </section>
  );
}
