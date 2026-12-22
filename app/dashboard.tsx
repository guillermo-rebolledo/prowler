import type { ReactNode } from "react";

export function Dashboard({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 md:py-16">
      <h1 className="font-editorial text-5xl leading-none tracking-tight sm:text-6xl lg:text-7xl">{title}</h1>
      <p className="mt-4 max-w-prose text-muted-foreground">{intro}</p>
      <div className="mt-8 grid items-start gap-8 md:mt-10 md:grid-cols-[minmax(0,2fr)_minmax(17rem,1fr)] lg:gap-12">
        {children}
      </div>
    </main>
  );
}
