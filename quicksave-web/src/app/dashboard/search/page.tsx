/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Search, UsersRound, Users, ArrowRightLeft } from "lucide-react";

function SearchContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const q = searchParams.get("q") || "";
  const [results, setResults] = useState<{ groups: any[]; members: any[]; transactions: any[] }>({
    groups: [],
    members: [],
    transactions: [],
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("adminAccessToken");
    if (!token) {
      router.push("/auth/login");
      return;
    }

    setLoading(true);
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/search?q=${encodeURIComponent(q)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((res) => {
        if (res.success && res.data) setResults(res.data);
      })
      .finally(() => setLoading(false));
  }, [q, router]);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Search className="w-6 h-6 text-[#FF8C00]" />
        <div>
          <h1 className="text-2xl font-bold">Search Results</h1>
          <p className="text-sm text-gray-500">Showing matches for &ldquo;{q}&rdquo;</p>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500">Searching...</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-[#11181C] rounded-2xl border border-gray-200 dark:border-gray-800 p-5 space-y-3">
            <h2 className="font-bold flex items-center gap-2 text-sm">
              <UsersRound className="w-4 h-4 text-[#FF8C00]" /> Groups ({results.groups.length})
            </h2>
            {results.groups.length === 0 ? (
              <p className="text-xs text-gray-500">No matching groups.</p>
            ) : (
              results.groups.map((g) => (
                <Link
                  key={g.id}
                  href={`/dashboard/groups/${g.id}`}
                  className="block p-3 rounded-lg hover:bg-gray-50 dark:hover:bg-[#1A2126] text-sm font-semibold"
                >
                  {g.name} <span className="text-xs text-gray-500">({g.status})</span>
                </Link>
              ))
            )}
          </div>

          <div className="bg-white dark:bg-[#11181C] rounded-2xl border border-gray-200 dark:border-gray-800 p-5 space-y-3">
            <h2 className="font-bold flex items-center gap-2 text-sm">
              <Users className="w-4 h-4 text-[#FF8C00]" /> Members ({results.members.length})
            </h2>
            {results.members.length === 0 ? (
              <p className="text-xs text-gray-500">No matching members.</p>
            ) : (
              results.members.map((m) => (
                <Link
                  key={m.id}
                  href={`/dashboard/members?q=${encodeURIComponent(m.email)}`}
                  className="block p-3 rounded-lg hover:bg-gray-50 dark:hover:bg-[#1A2126] text-sm"
                >
                  <p className="font-semibold">{m.firstName} {m.lastName}</p>
                  <p className="text-xs text-gray-500">{m.email}</p>
                </Link>
              ))
            )}
          </div>

          <div className="bg-white dark:bg-[#11181C] rounded-2xl border border-gray-200 dark:border-gray-800 p-5 space-y-3">
            <h2 className="font-bold flex items-center gap-2 text-sm">
              <ArrowRightLeft className="w-4 h-4 text-[#FF8C00]" /> Transactions ({results.transactions.length})
            </h2>
            {results.transactions.length === 0 ? (
              <p className="text-xs text-gray-500">No matching transactions.</p>
            ) : (
              results.transactions.map((t) => (
                <Link
                  key={t.id}
                  href="/dashboard/transactions"
                  className="block p-3 rounded-lg hover:bg-gray-50 dark:hover:bg-[#1A2126] text-sm"
                >
                  <p className="font-semibold">{t.type} — ₦{Number(t.amount).toLocaleString()}</p>
                  <p className="text-xs text-gray-500">{t.reference}</p>
                </Link>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminSearchPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-gray-500">Loading search...</div>}>
      <SearchContent />
    </Suspense>
  );
}
