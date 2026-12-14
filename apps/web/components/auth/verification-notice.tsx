import Link from "next/link";

export function VerificationNotice({
  user,
}: {
  user: {
    role?: string;
    emailVerified?: boolean;
  };
}) {
  if (user.role === "SUPER_ADMIN" || user.emailVerified !== false)
    return null;
  return (
    <aside
      role="status"
      className="relative z-30 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-[#4a1115]/10 bg-[#f5e2e5] px-5 py-3 text-center text-xs leading-5 text-[#4a1115]"
    >
      <span>Verificar tu correo es opcional.</span>
      <Link
        href="/verify-email"
        className="font-semibold underline underline-offset-4"
      >
        Verificar correo
      </Link>
    </aside>
  );
}
