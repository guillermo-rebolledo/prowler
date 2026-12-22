import type { ReactNode } from "react";

export function Dashboard({ title, intro, actions, children }: {
  title: string;
  intro?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 md:py-10">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <div>
          <h1 className="font-editorial text-3xl leading-tight min-[400px]:text-4xl tracking-tight sm:text-5xl">{title}</h1>
          {intro && <p className="mt-1 max-w-prose text-sm/6 text-muted-foreground">{intro}</p>}
        </div>
        {actions}
      </div>
      <div className="mt-6 grid items-start gap-6 md:mt-8 md:grid-cols-[minmax(0,1fr)_18rem] lg:grid-cols-[minmax(0,1fr)_20rem]">
        {children}
      </div>
    </main>
  );
}
