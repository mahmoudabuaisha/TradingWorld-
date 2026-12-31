import Link from "next/link";
export default function NotFound() {
  return (
    <div className="grid min-h-[50vh] place-items-center text-center">
      <div>
        <p className="num text-5xl font-semibold text-accent-ink">404</p>
        <p className="mt-3">هذه الصفحة غير موجودة · This page doesn&apos;t exist</p>
        <Link className="btn mt-5" href="/">
          الرئيسية · Home
        </Link>
      </div>
    </div>
  );
}
