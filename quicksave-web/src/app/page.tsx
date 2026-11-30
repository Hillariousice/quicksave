"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Shield,
  Smartphone,
  Download,
  UsersRound,
  TrendingUp,
  Landmark,
  Wallet,
  ArrowRight,
  CheckCircle2,
  QrCode,
  X,
} from "lucide-react";

const ANDROID_URL =
  process.env.NEXT_PUBLIC_ANDROID_DOWNLOAD_URL ||
  "https://play.google.com/store/apps";
const IOS_URL =
  process.env.NEXT_PUBLIC_IOS_DOWNLOAD_URL ||
  "https://apps.apple.com/";

export default function HomePage() {
  const [downloadModal, setDownloadModal] = useState<"android" | "ios" | null>(
    null
  );

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white flex flex-col">
      {/* Navigation */}
      <header className="border-b border-gray-800/80 bg-[#0A0A0A]/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#FF8C00]/15 border border-[#FF8C00]/30 flex items-center justify-center">
              <Shield className="w-5 h-5 text-[#FF8C00]" />
            </div>
            <span className="font-bold tracking-widest text-lg text-[#FF8C00]">
              QUICKSAVE
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm text-gray-300">
            <a href="#features" className="hover:text-white transition-colors">
              Features
            </a>
            <a href="#download" className="hover:text-white transition-colors">
              Download App
            </a>
            <Link href="/auth/login" className="hover:text-white transition-colors">
              Admin Console
            </Link>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href="/auth/login"
              className="px-4 py-2 rounded-lg text-sm font-semibold text-gray-300 hover:text-white border border-gray-800 hover:border-gray-700 transition-colors"
            >
              Sign In
            </Link>
            <a
              href="#download"
              className="px-4 py-2 rounded-lg text-sm font-bold bg-[#FF8C00] text-black hover:bg-[#e67e00] transition-colors inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              Get App
            </a>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="max-w-7xl mx-auto px-6 py-20 md:py-28 grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#FF8C00]/10 border border-[#FF8C00]/30 text-[#FF8C00] text-xs font-bold tracking-wider uppercase">
              <Smartphone className="w-3.5 h-3.5" />
              iOS & Android Mobile App Available
            </div>

            <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight leading-tight">
              Save Together.{" "}
              <span className="text-[#FF8C00]">Invest Smarter.</span>
            </h1>

            <p className="text-gray-400 text-lg max-w-xl leading-relaxed">
              QuickSave combines automated group Ajo savings, high-yield fixed
              vaults, and global US stock & ETF investing in one secure
              multi-currency mobile wallet.
            </p>

            <div className="flex flex-wrap gap-4 pt-2" id="download">
              <button
                onClick={() => setDownloadModal("android")}
                className="px-6 py-3.5 rounded-xl bg-[#FF8C00] text-black font-bold text-sm hover:bg-[#e67e00] transition-colors inline-flex items-center gap-3"
              >
                <Download className="w-5 h-5" />
                Download for Android
              </button>

              <button
                onClick={() => setDownloadModal("ios")}
                className="px-6 py-3.5 rounded-xl bg-[#141A1F] border border-gray-700 text-white font-bold text-sm hover:border-[#FF8C00] transition-colors inline-flex items-center gap-3"
              >
                <Smartphone className="w-5 h-5 text-[#FF8C00]" />
                Download for iOS
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-4 text-xs text-gray-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                Bank-grade KYC & 2FA
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                NGN, USD & USDT Wallets
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                Up to 18% APY Fixed Vaults
              </span>
            </div>
          </div>

          {/* Mobile Preview Card */}
          <div className="relative">
            <div className="rounded-3xl bg-gradient-to-br from-[#161E24] to-[#0E1215] border border-gray-800 p-8 shadow-2xl space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-gray-400 uppercase tracking-wider">
                    Total Portfolio
                  </p>
                  <p className="text-3xl font-extrabold mt-1">₦2,450,000</p>
                  <p className="text-xs text-emerald-400 mt-1">
                    +14.8% annual yield & brokerage returns
                  </p>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-[#FF8C00]/15 flex items-center justify-center">
                  <TrendingUp className="w-6 h-6 text-[#FF8C00]" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-[#0A0A0A]/80 border border-gray-800">
                  <p className="text-xs text-gray-400">Ajo Group Circles</p>
                  <p className="text-lg font-bold mt-1">Automated</p>
                </div>
                <div className="p-4 rounded-2xl bg-[#0A0A0A]/80 border border-gray-800">
                  <p className="text-xs text-gray-400">US Stocks & ETFs</p>
                  <p className="text-lg font-bold mt-1">Fractional USD</p>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between border-t border-gray-800 text-sm">
                <span className="text-gray-400">Managing the platform?</span>
                <Link
                  href="/auth/login"
                  className="text-[#FF8C00] font-bold inline-flex items-center gap-1.5 hover:underline"
                >
                  Open Admin Console
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Features Section */}
        <section
          id="features"
          className="border-t border-gray-800/80 bg-[#0E1114] py-20"
        >
          <div className="max-w-7xl mx-auto px-6">
            <div className="text-center max-w-2xl mx-auto mb-14">
              <h2 className="text-3xl font-bold">Everything you need to grow wealth</h2>
              <p className="text-gray-400 text-sm mt-3">
                Built for rotating group savings, fixed-income security, and
                global market access.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <FeatureCard
                icon={<UsersRound className="w-5 h-5 text-[#FF8C00]" />}
                title="Group Ajo Savings"
                desc="Create or join trusted savings circles with automated rotation slots and payout reminders."
              />
              <FeatureCard
                icon={<Landmark className="w-5 h-5 text-[#FF8C00]" />}
                title="Fixed-Yield Vaults"
                desc="Lock NGN or USD into flexible or fixed-term treasury plans with daily yield accrual."
              />
              <FeatureCard
                icon={<TrendingUp className="w-5 h-5 text-[#FF8C00]" />}
                title="US Stocks & ETFs"
                desc="Buy fractional shares of AAPL, NVDA, SPY, and VOO directly from your USD wallet."
              />
              <FeatureCard
                icon={<Wallet className="w-5 h-5 text-[#FF8C00]" />}
                title="Multi-Currency Wallet"
                desc="Instant NGN, USD, and USDT balances with Paystack & bank payout rails."
              />
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-gray-800 py-8 px-6 text-xs text-gray-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-4">
          <span>© {new Date().getFullYear()} QuickSave. All rights reserved.</span>
          <div className="flex gap-6">
            <a href="#download" className="hover:text-white">
              Download Mobile App
            </a>
            <Link href="/auth/login" className="hover:text-white">
              Admin Login
            </Link>
            <Link href="/auth/signup" className="hover:text-white">
              Admin Sign Up
            </Link>
          </div>
        </div>
      </footer>

      {/* Mobile App Download Modal */}
      {downloadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-[#11181C] border border-gray-800 rounded-2xl max-w-md w-full p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <QrCode className="w-5 h-5 text-[#FF8C00]" />
                {downloadModal === "android"
                  ? "Download QuickSave for Android"
                  : "Download QuickSave for iOS"}
              </h3>
              <button
                onClick={() => setDownloadModal(null)}
                className="text-gray-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-gray-400">
              {downloadModal === "android"
                ? "Install QuickSave on your Android device via Google Play or direct APK build."
                : "Install QuickSave on your iPhone or iPad via the App Store."}
            </p>

            <a
              href={downloadModal === "android" ? ANDROID_URL : IOS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3 rounded-xl bg-[#FF8C00] text-black font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#e67e00] transition-colors"
            >
              <Download className="w-4 h-4" />
              {downloadModal === "android"
                ? "Continue to Android Download"
                : "Continue to iOS Download"}
            </a>

            <button
              onClick={() => setDownloadModal(null)}
              className="w-full py-2.5 rounded-xl border border-gray-800 text-xs text-gray-400 hover:text-white"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <div className="p-6 rounded-2xl bg-[#11181C] border border-gray-800 space-y-3">
      <div className="w-10 h-10 rounded-xl bg-[#FF8C00]/10 flex items-center justify-center">
        {icon}
      </div>
      <h3 className="font-bold text-base">{title}</h3>
      <p className="text-xs text-gray-400 leading-relaxed">{desc}</p>
    </div>
  );
}
