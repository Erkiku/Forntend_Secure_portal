import Link from 'next/link';

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#060b18] px-4 text-center text-slate-100">
      <h1 className="text-2xl font-bold">Page Not Found</h1>
      <p className="mt-2 text-sm text-slate-400">
        The requested portal route does not exist.
      </p>
      <Link
        href="/"
        className="mt-5 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
      >
        Return Home
      </Link>
    </main>
  );
}
