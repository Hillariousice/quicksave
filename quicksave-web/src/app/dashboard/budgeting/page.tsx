/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Wallet, CalendarClock, AlertTriangle, RefreshCw } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000/api/v1";
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function BudgetingAdminPage() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadOverview = useCallback(async () => {
    const token = typeof window !== "undefined" ? localStorage.getItem("adminAccessToken") : null;
    if (!token) {
      router.push("/auth/login");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/budget/admin/overview`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await res.json();
      if (result.success) setData(result.data);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const stats = data?.stats || {};

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Budgeting & Salary Dispensing</h1>
          <p className="text-sm text-gray-500">
            Monitor locked monthly salaries, scheduled disbursements, and emergency withdrawals.
          </p>
        </div>
        <button
          onClick={loadOverview}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-800 hover:border-[#FF8C00] text-sm font-semibold"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-5 rounded-xl bg-white dark:bg-[#11181C] border border-gray-200 dark:border-gray-800">
          <div className="flex justify-between text-xs font-bold text-gray-500 uppercase">
            <span>Active Salary Plans</span>
            <CalendarClock className="w-4 h-4 text-[#FF8C00]" />
          </div>
          <p className="text-2xl font-bold mt-2">{(stats.activePlans ?? 0).toLocaleString()}</p>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-[#11181C] border border-gray-200 dark:border-gray-800">
          <div className="flex justify-between text-xs font-bold text-gray-500 uppercase">
            <span>Locked Salary Pool</span>
            <Wallet className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold mt-2">
            ₦{Number(stats.totalLockedPool ?? 0).toLocaleString()}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-[#11181C] border border-gray-200 dark:border-gray-800">
          <div className="flex justify-between text-xs font-bold text-gray-500 uppercase">
            <span>Emergency Withdrawals</span>
            <AlertTriangle className="w-4 h-4 text-red-500" />
          </div>
          <p className="text-2xl font-bold mt-2">{(stats.emergencyWithdrawals ?? 0).toLocaleString()}</p>
        </div>
      </div>

      <div className="bg-white dark:bg-[#11181C] rounded-2xl border border-gray-200 dark:border-gray-800 overflow-hidden">
        <div className="p-5 border-b border-gray-200 dark:border-gray-800 font-bold">
          User Salary Plans
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 dark:bg-[#1A2126] text-xs text-gray-500 uppercase">
              <tr>
                <th className="px-6 py-3">User</th>
                <th className="px-6 py-3">Plan</th>
                <th className="px-6 py-3">Frequency</th>
                <th className="px-6 py-3">Remaining</th>
                <th className="px-6 py-3">Allowed Days</th>
                <th className="px-6 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {(data?.plans || []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-gray-500">
                    No salary plans created yet.
                  </td>
                </tr>
              ) : (
                data.plans.map((p: any) => (
                  <tr key={p.id} className="border-t border-gray-100 dark:border-gray-800">
                    <td className="px-6 py-4 font-semibold">
                      {p.user ? `${p.user.firstName} ${p.user.lastName}` : "User"}
                    </td>
                    <td className="px-6 py-4">{p.title}</td>
                    <td className="px-6 py-4">
                      {p.dispenseFrequency} ({p.dispensePercentage}%)
                    </td>
                    <td className="px-6 py-4 font-bold">
                      {p.currency} {Number(p.remainingBalance).toLocaleString()}
                    </td>
                    <td className="px-6 py-4 text-xs text-gray-500">
                      {(p.allowedWithdrawalDays || []).map((d: number) => DAYS[d]).join(", ")}
                    </td>
                    <td className="px-6 py-4">
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#FF8C00]/15 text-[#FF8C00]">
                        {p.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
