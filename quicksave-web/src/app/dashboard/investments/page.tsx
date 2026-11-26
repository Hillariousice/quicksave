/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useState } from "react";
import { TrendingUp, Landmark, DollarSign, Search, RefreshCw } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000/api/v1";

export default function InvestmentsPage() {
  const [tab, setTab] = useState<"fixed" | "brokerage">("fixed");
  const [portfolio, setPortfolio] = useState<any>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  const [selectedPlan, setSelectedPlan] = useState<any>(null);
  const [planAmount, setPlanAmount] = useState("");
  const [transferAmount, setTransferAmount] = useState("");
  const [orderSymbol, setOrderSymbol] = useState("AAPL");
  const [orderSide, setOrderSide] = useState<"BUY" | "SELL">("BUY");
  const [orderNotional, setOrderNotional] = useState("");

  const getToken = () =>
    typeof window !== "undefined" ? localStorage.getItem("adminAccessToken") : null;

  const authFetch = useCallback(async (path: string, init?: RequestInit) => {
    const token = getToken();
    const res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers || {}),
      },
    });
    return res.json();
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, plansRes, assetsRes] = await Promise.all([
        authFetch("/investments/portfolio"),
        authFetch("/investments/plans"),
        authFetch(`/investments/brokerage/assets${query ? `?q=${encodeURIComponent(query)}` : ""}`),
      ]);
      if (pRes.success) setPortfolio(pRes.data);
      if (plansRes.success) setPlans(plansRes.data);
      if (assetsRes.success) setAssets(assetsRes.data);
    } catch (err) {
      console.error("Failed to load investments", err);
    } finally {
      setLoading(false);
    }
  }, [authFetch, query]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan) return;
    const res = await authFetch("/investments/subscribe", {
      method: "POST",
      body: JSON.stringify({ planId: selectedPlan.id, amount: Number(planAmount) }),
    });
    setMessage(res.message || (res.success ? "Subscribed" : "Subscription failed"));
    if (res.success) {
      setSelectedPlan(null);
      setPlanAmount("");
      loadData();
    }
  };

  const handleRedeem = async (positionId: string) => {
    const res = await authFetch(`/investments/positions/${positionId}/redeem`, {
      method: "POST",
    });
    setMessage(res.message || "Redeemed");
    if (res.success) loadData();
  };

  const handleBrokerageTransfer = async (direction: "fund" | "withdraw") => {
    const res = await authFetch(`/investments/brokerage/${direction}`, {
      method: "POST",
      body: JSON.stringify({ amountUSD: Number(transferAmount) }),
    });
    setMessage(res.message || "Transfer complete");
    if (res.success) {
      setTransferAmount("");
      loadData();
    }
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch("/investments/brokerage/orders", {
      method: "POST",
      body: JSON.stringify({
        symbol: orderSymbol,
        side: orderSide,
        orderType: "MARKET",
        notionalUSD: Number(orderNotional),
      }),
    });
    setMessage(res.message || "Order submitted");
    if (res.success) {
      setOrderNotional("");
      loadData();
    }
  };

  const fy = portfolio?.fixedYield;
  const brk = portfolio?.brokerage;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Investments</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Fixed-yield savings vaults & third-party US brokerage ({brk?.provider || "MOCK"})
          </p>
        </div>
        <button
          onClick={loadData}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-800 hover:border-[#FF8C00] text-sm font-medium"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-[#FF8C00]/10 border border-[#FF8C00]/30 text-sm text-[#FF8C00] flex justify-between items-center">
          <span>{message}</span>
          <button onClick={() => setMessage(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-5 rounded-xl bg-white dark:bg-[#111] border border-gray-200 dark:border-gray-800">
          <div className="flex items-center justify-between text-sm text-gray-500">
            <span>NGN Fixed Yield</span>
            <Landmark className="w-4 h-4 text-[#FF8C00]" />
          </div>
          <p className="text-2xl font-bold mt-2">
            ₦{((fy?.ngnPrincipal || 0) + (fy?.ngnYield || 0)).toLocaleString()}
          </p>
          <p className="text-xs text-green-500 mt-1">+₦{(fy?.ngnYield || 0).toLocaleString()} accrued</p>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-[#111] border border-gray-200 dark:border-gray-800">
          <div className="flex items-center justify-between text-sm text-gray-500">
            <span>USD Brokerage Total</span>
            <TrendingUp className="w-4 h-4 text-[#FF8C00]" />
          </div>
          <p className="text-2xl font-bold mt-2">${(brk?.totalValueUSD || 0).toFixed(2)}</p>
          <p className="text-xs text-gray-500 mt-1">
            Cash: ${(brk?.cashBalanceUSD || 0).toFixed(2)} • Holdings: ${(brk?.holdingsValueUSD || 0).toFixed(2)}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-[#111] border border-gray-200 dark:border-gray-800">
          <div className="flex items-center justify-between text-sm text-gray-500">
            <span>Unrealized P/L</span>
            <DollarSign className="w-4 h-4 text-[#FF8C00]" />
          </div>
          <p
            className={`text-2xl font-bold mt-2 ${
              (brk?.unrealizedPlUSD || 0) >= 0 ? "text-green-500" : "text-red-500"
            }`}
          >
            {(brk?.unrealizedPlUSD || 0) >= 0 ? "+" : ""}${(brk?.unrealizedPlUSD || 0).toFixed(2)}
          </p>
          <p className="text-xs text-gray-500 mt-1">{fy?.activeCount || 0} active yield positions</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-gray-200 dark:border-gray-800 pb-2">
        <button
          onClick={() => setTab("fixed")}
          className={`px-4 py-2 rounded-lg text-sm font-semibold ${
            tab === "fixed" ? "bg-[#FF8C00] text-white" : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
          }`}
        >
          Fixed-Yield Vaults
        </button>
        <button
          onClick={() => setTab("brokerage")}
          className={`px-4 py-2 rounded-lg text-sm font-semibold ${
            tab === "brokerage" ? "bg-[#FF8C00] text-white" : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
          }`}
        >
          US Stocks & ETFs ({brk?.provider || "MOCK"})
        </button>
      </div>

      {tab === "fixed" ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Yield Plans</h2>
            {plans.map((plan) => (
              <div
                key={plan.id}
                className="p-4 rounded-xl bg-white dark:bg-[#111] border border-gray-200 dark:border-gray-800 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{plan.name}</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FF8C00]/15 text-[#FF8C00]">
                    {plan.annualYieldRate}% APY
                  </span>
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400">{plan.description}</p>
                <div className="flex items-center justify-between pt-2 text-xs text-gray-500">
                  <span>
                    {plan.lockDays === 0 ? "Flexible" : `${plan.lockDays} Days`} • Min {plan.currency}{" "}
                    {plan.minAmount.toLocaleString()}
                  </span>
                  <button
                    onClick={() => setSelectedPlan(plan)}
                    className="px-3 py-1.5 rounded-lg bg-[#FF8C00] text-white font-semibold"
                  >
                    Invest
                  </button>
                </div>
              </div>
            ))}

            {selectedPlan && (
              <form
                onSubmit={handleSubscribe}
                className="p-4 rounded-xl bg-white dark:bg-[#111] border border-[#FF8C00] space-y-3"
              >
                <p className="font-semibold text-sm">Invest in {selectedPlan.name}</p>
                <input
                  type="number"
                  required
                  value={planAmount}
                  onChange={(e) => setPlanAmount(e.target.value)}
                  placeholder={`Amount (${selectedPlan.currency})`}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-800 bg-transparent text-sm"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-[#FF8C00] text-white text-sm font-semibold"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPlan(null)}
                    className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-800 text-sm"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>

          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Active & Past Positions</h2>
            {(fy?.positions || []).length === 0 ? (
              <p className="text-sm text-gray-500">No fixed-yield positions yet.</p>
            ) : (
              fy.positions.map((pos: any) => (
                <div
                  key={pos.id}
                  className="p-4 rounded-xl bg-white dark:bg-[#111] border border-gray-200 dark:border-gray-800 space-y-2"
                >
                  <div className="flex justify-between items-center">
                    <span className="font-semibold">{pos.plan?.name}</span>
                    <span className="text-xs font-bold text-[#FF8C00]">{pos.status}</span>
                  </div>
                  <p className="text-sm text-gray-500">
                    Principal: {pos.currency} {pos.principal.toLocaleString()} • Yield: +{pos.currency}{" "}
                    {pos.accruedYield.toFixed(2)}
                  </p>
                  {(pos.status === "ACTIVE" || pos.status === "MATURED") && (
                    <button
                      onClick={() => handleRedeem(pos.id)}
                      className="px-3 py-1.5 rounded-lg border border-[#FF8C00] text-[#FF8C00] text-xs font-semibold"
                    >
                      Redeem to Wallet
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white dark:bg-[#111] border border-gray-200 dark:border-gray-800">
              <Search className="w-4 h-4 text-gray-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search US stocks or ETFs (AAPL, NVDA, SPY)..."
                className="flex-1 bg-transparent text-sm outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {assets.map((asset) => (
                <button
                  key={asset.symbol}
                  onClick={() => setOrderSymbol(asset.symbol)}
                  className={`p-4 rounded-xl border text-left transition ${
                    orderSymbol === asset.symbol
                      ? "border-[#FF8C00] bg-[#FF8C00]/5"
                      : "border-gray-200 dark:border-gray-800 bg-white dark:bg-[#111]"
                  }`}
                >
                  <div className="flex justify-between items-center">
                    <span className="font-bold">{asset.symbol}</span>
                    <span className="font-semibold">${asset.price.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center mt-1 text-xs text-gray-500">
                    <span className="truncate max-w-[160px]">{asset.name}</span>
                    <span className={asset.changePercent >= 0 ? "text-green-500" : "text-red-500"}>
                      {asset.changePercent >= 0 ? "+" : ""}
                      {asset.changePercent.toFixed(2)}%
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-white dark:bg-[#111] border border-gray-200 dark:border-gray-800 space-y-3">
              <h3 className="font-semibold text-sm">Brokerage Cash Transfer (USD)</h3>
              <input
                type="number"
                value={transferAmount}
                onChange={(e) => setTransferAmount(e.target.value)}
                placeholder="Amount USD"
                className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-800 bg-transparent text-sm"
              />
              <div className="flex gap-2">
                <button
                  onClick={() => handleBrokerageTransfer("fund")}
                  className="flex-1 py-2 rounded-lg bg-[#FF8C00] text-white text-xs font-semibold"
                >
                  Fund from Wallet
                </button>
                <button
                  onClick={() => handleBrokerageTransfer("withdraw")}
                  className="flex-1 py-2 rounded-lg border border-gray-200 dark:border-gray-800 text-xs font-semibold"
                >
                  Withdraw
                </button>
              </div>
            </div>

            <form
              onSubmit={handlePlaceOrder}
              className="p-4 rounded-xl bg-white dark:bg-[#111] border border-gray-200 dark:border-gray-800 space-y-3"
            >
              <h3 className="font-semibold text-sm">Place Market Order ({orderSymbol})</h3>
              <div className="flex gap-2">
                {(["BUY", "SELL"] as const).map((side) => (
                  <button
                    type="button"
                    key={side}
                    onClick={() => setOrderSide(side)}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold ${
                      orderSide === side
                        ? "bg-[#FF8C00] text-white"
                        : "border border-gray-200 dark:border-gray-800"
                    }`}
                  >
                    {side}
                  </button>
                ))}
              </div>
              <input
                type="number"
                required
                value={orderNotional}
                onChange={(e) => setOrderNotional(e.target.value)}
                placeholder="Order Amount (USD)"
                className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-800 bg-transparent text-sm"
              />
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-[#FF8C00] text-white text-sm font-semibold"
              >
                {orderSide} {orderSymbol}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
