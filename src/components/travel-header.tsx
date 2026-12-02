import Image from "next/image";

/** Overview photos (Unsplash licence, credits in the README). Text sits on a dark shade, so it reads in both themes. */
export function TravelHeader({ name, line }: { name: string | null; line: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <div className="relative h-44 overflow-hidden rounded-xl sm:col-span-2 sm:h-52">
        <Image src="/photos/wing.webp" alt="" fill sizes="(min-width: 640px) 66vw, 100vw" className="object-cover" loading="lazy" unoptimized />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-950/60 to-slate-950/10" />
        <div className="absolute inset-0 flex flex-col justify-end p-5 sm:p-6">
          <p className="text-xl font-semibold text-white sm:text-2xl">{name ? `Welcome back, ${name}` : "Welcome to Meno"}</p>
          <p className="mt-1 max-w-md text-sm text-slate-100">{line}</p>
        </div>
      </div>
      <div className="hidden grid-cols-1 grid-rows-2 gap-4 sm:grid">
        {["terminal", "travellers"].map((p) => (
          <div key={p} className="relative overflow-hidden rounded-xl">
            <Image src={`/photos/${p}.webp`} alt="" fill sizes="33vw" className="object-cover" loading="lazy" unoptimized />
          </div>
        ))}
      </div>
    </div>
  );
}
