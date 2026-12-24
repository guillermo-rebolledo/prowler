import type { ReactNode } from "react";

export function Dashboard({ title, intro, actions, children }: {
  title: string;
  intro?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pt-7 pb-12 sm:px-8 md:pt-11">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <h1 className="font-editorial text-4xl leading-none tracking-tight sm:text-5xl">{title}</h1>
          {intro && <p className="mt-3 max-w-prose text-sm/6 text-muted-foreground">{intro}</p>}
        </div>
        {actions}
      </div>
      <div className="mt-7 sm:mt-9">{children}</div>
    </main>
  );
}
