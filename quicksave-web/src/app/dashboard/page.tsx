/* eslint-disable react-hooks/static-components */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  Download,
  Activity,
  Users,
  UsersRound,
  Wallet,
  TrendingUp,
  Ticket,
  ArrowRight,
} from "lucide-react";
import TransactionTable from "@/src/components/Dashboard/TransactionTable";
import { useRouter } from "next/navigation";
import { downloadCSV } from "@/src/utils/export";

export default function DashboardPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dateRange, setDateRange] = useState("30");
  const router = useRouter();

  useEffect(() => {
    const token = localStorage.getItem("adminAccessToken");
    if (!token) {
      router.push("/auth/login");
      return;
    }

    const fetchStats = async () => {
      setLoading(true);
      setError("");
      try {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL;
        if (!apiUrl) {
          setError("Configuration Error: NEXT_PUBLIC_API_URL is missing.");
          setLoading(false);
          return;
        }

        const res = await fetch(`${apiUrl}/admin/dashboard?range=${dateRange}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        });

        const result = await res.json();
        if (res.ok && result.success) {
          setData(result.data);
        } else {
          setError(result.message || "Failed to load dashboard data");
        }
      } catch {
        setError("Network error. Backend might be sleeping or offline. Please refresh.");
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
  }, [router, dateRange]);

  const ListCard = ({ title, items, isGroup, onClickAll, onItemClick }: any) => (
    <div className="bg-white dark:bg-[#11181C] rounded-2xl border border-gray-200 dark:border-gray-800 p-6 flex-1 shadow-sm">
      <div className="flex justify-between items-center mb-6">
        <h3 className="text-lg font-bold">{title}</h3>
        <button
          className="text-xs font-bold text-gray-500 hover:text-[#FF8C00]"
          onClick={onClickAll}
        >
          VIEW ALL
        </button>
      </div>
      <div className="space-y-3">
        {!items || items.length === 0 ? (
          <p className="text-sm text-gray-500">No recent records yet.</p>
        ) : (
          items.map((item: any, i: number) => (
            <button
              type="button"
              key={item.id || i}
              onClick={() => onItemClick?.(item)}
              className="w-full text-left flex justify-between items-center p-3 rounded-xl hover:bg-gray-50 dark:hover:bg-[#1A2126] transition-colors cursor-pointer border border-transparent dark:hover:border-gray-800"
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-lg flex items-center justify-center text-sm font-bold text-white ${
                    isGroup ? "bg-[#FF8C00]/80" : "bg-gray-800"
                  }`}
                >
                  {item.initial || item.name?.charAt(0)}
                </div>
                <div>
                  <p className="font-bold text-sm">{item.name}</p>
                  <p className="text-xs text-gray-500">{item.sub}</p>
                </div>
              </div>
              <p className="text-xs text-gray-400">{item.time}</p>
            </button>
          ))
        )}
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-4">
        <Activity className="w-8 h-8 text-[#FF8C00] animate-spin" />
        <p className="text-gray-500 animate-pulse">Loading platform metrics...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-8 text-center">
        <div className="bg-red-500/10 text-red-500 p-4 rounded-xl mb-4 border border-red-500/20">
          {error}
        </div>
        <button
          onClick={() => window.location.reload()}
          className="bg-[#FF8C00] text-black px-4 py-2 rounded-lg font-bold text-sm"
        >
          RETRY CONNECTION
        </button>
      </div>
    );
  }

  if (!data) return null;

  const stats = data.stats || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4 mb-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
            Overview
          </h1>
          <p className="text-gray-500 text-sm">
            Platform performance and real-time activity.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            className="bg-white dark:bg-[#11181C] border border-gray-200 dark:border-gray-800 px-3 py-2 rounded-lg text-sm font-semibold outline-none"
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="365">Last 365 days</option>
          </select>
          <button
            onClick={() =>
              downloadCSV(data.recentTransactions || [], "Transactions_Report")
            }
            className="flex items-center gap-2 bg-[#FF8C00] hover:bg-[#e67e00] px-4 py-2 rounded-lg text-sm font-bold text-black transition-colors"
          >
            <Download className="w-4 h-4" /> EXPORT REPORT
          </button>
        </div>
      </div>

      {/* KPI Cards Row — all linked and backed by live Prisma stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard
          href="/dashboard/members"
          title="Total Members"
          value={(stats.totalUsers ?? 0).toLocaleString()}
          sub={`+${stats.newUsersInRange ?? 0} in last ${dateRange}d`}
          icon={<Users className="w-4 h-4 text-[#FF8C00]" />}
        />
        <KpiCard
          href="/dashboard/groups"
          title="Total Groups"
          value={(stats.totalGroups ?? 0).toLocaleString()}
          sub={`+${stats.newGroupsInRange ?? 0} in last ${dateRange}d`}
          icon={<UsersRound className="w-4 h-4 text-[#FF8C00]" />}
        />
        <KpiCard
          href="/dashboard/transactions"
          title="Platform Savings"
          value={`₦${Number(stats.totalPlatformSavings ?? 0).toLocaleString()}`}
          sub="Wallets + Active Vaults"
          icon={<Wallet className="w-4 h-4 text-emerald-500" />}
        />
        <KpiCard
          href="/dashboard/investments"
          title="Active Investments"
          value={(stats.activeInvestments ?? 0).toLocaleString()}
          sub="Fixed-yield positions"
          icon={<TrendingUp className="w-4 h-4 text-[#FF8C00]" />}
        />
        <KpiCard
          href="/dashboard/tickets"
          title="Open Tickets"
          value={(stats.openTickets ?? 0).toLocaleString()}
          sub="Support queue"
          icon={<Ticket className="w-4 h-4 text-blue-500" />}
        />
      </div>

      <div className="bg-white dark:bg-[#11181C] rounded-2xl border border-gray-200 dark:border-gray-800 p-6 shadow-sm transition-colors">
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.chartData || []}>
              <defs>
                <linearGradient id="colorCont" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#333"
                opacity={0.2}
              />
              <XAxis
                dataKey="name"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fill: "#6b7280" }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fill: "#6b7280" }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#1A2126",
                  borderColor: "#333",
                  color: "#fff",
                }}
              />
              <Area
                type="monotone"
                dataKey="contributions"
                stroke="#10B981"
                fill="url(#colorCont)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        <ListCard
          title="Recently Added Groups"
          isGroup={true}
          items={data.recentGroups}
          onClickAll={() => router.push("/dashboard/groups")}
          onItemClick={(item: any) => router.push(`/dashboard/groups/${item.id}`)}
        />
        <ListCard
          title="Recently Added Members"
          isGroup={false}
          items={data.recentMembers}
          onClickAll={() => router.push("/dashboard/members")}
          onItemClick={(item: any) =>
            router.push(`/dashboard/members?q=${encodeURIComponent(item.email || item.name)}`)
          }
        />
      </div>

      <TransactionTable
        data={data.recentTransactions || []}
        onClick={() => router.push("/dashboard/transactions")}
      />
    </div>
  );
}

function KpiCard({
  href,
  title,
  value,
  sub,
  icon,
}: {
  href: string;
  title: string;
  value: string | number;
  sub: string;
  icon: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="group bg-white dark:bg-[#11181C] p-5 rounded-2xl border border-gray-200 dark:border-gray-800 hover:border-[#FF8C00] transition-colors shadow-sm block"
    >
      <div className="flex items-center justify-between text-xs font-bold text-gray-500 uppercase tracking-wider">
        <span>{title}</span>
        {icon}
      </div>
      <p className="text-2xl font-bold mt-2 text-gray-900 dark:text-white">{value}</p>
      <div className="flex items-center justify-between mt-2 text-xs text-gray-500">
        <span>{sub}</span>
        <ArrowRight className="w-3.5 h-3.5 text-gray-400 group-hover:text-[#FF8C00] transition-colors" />
      </div>
    </Link>
  );
}
