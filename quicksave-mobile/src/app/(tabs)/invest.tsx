import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Colors, Radius, Spacing } from '@/theme/Colors';
import { useAppDispatch, useAppSelector } from '@/store';
import {
  fetchInvestmentPlans,
  fetchInvestmentPortfolio,
  searchBrokerageAssets,
} from '@/store/slices/investmentSlice';
import { BrokerageAsset, InvestmentPlan, investmentApi } from '@/api/investmentApi';

type ActiveTab = 'fixed' | 'brokerage';

export default function InvestScreen() {
  const router = useRouter();
  const colorScheme = useColorScheme();
  const theme = colorScheme === 'dark' ? Colors.dark : Colors.light;
  const dispatch = useAppDispatch();

  const { portfolio, plans, assets, loading } = useAppSelector((s) => s.investment);

  const [activeTab, setActiveTab] = useState<ActiveTab>('fixed');
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Fixed-yield subscribe modal
  const [selectedPlan, setSelectedPlan] = useState<InvestmentPlan | null>(null);
  const [planAmount, setPlanAmount] = useState('');

  // Brokerage fund/withdraw modal
  const [transferModal, setTransferModal] = useState<'fund' | 'withdraw' | null>(null);
  const [transferAmount, setTransferAmount] = useState('');

  // Brokerage order modal
  const [selectedAsset, setSelectedAsset] = useState<BrokerageAsset | null>(null);
  const [orderSide, setOrderSide] = useState<'BUY' | 'SELL'>('BUY');
  const [orderNotional, setOrderNotional] = useState('');

  const loadAll = useCallback(async () => {
    await Promise.all([
      dispatch(fetchInvestmentPortfolio()),
      dispatch(fetchInvestmentPlans()),
      dispatch(searchBrokerageAssets(searchQuery || undefined)),
    ]);
  }, [dispatch, searchQuery]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  };

  const handleSubscribe = async () => {
    if (!selectedPlan) return;
    const amount = Number(planAmount);
    if (!amount || amount <= 0) {
      Alert.alert('Invalid amount', 'Enter a valid amount to invest.');
      return;
    }

    try {
      setSubmitting(true);
      await investmentApi.subscribePlan(selectedPlan.id, amount);
      Alert.alert('Success', `Invested in ${selectedPlan.name}`);
      setSelectedPlan(null);
      setPlanAmount('');
      await loadAll();
    } catch (err: any) {
      Alert.alert('Subscription Failed', err.response?.data?.message || 'Could not complete investment');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRedeem = async (positionId: string, name: string) => {
    Alert.alert('Redeem Position', `Redeem ${name} back to your wallet?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Redeem',
        onPress: async () => {
          try {
            setSubmitting(true);
            await investmentApi.redeemPosition(positionId);
            Alert.alert('Redeemed', 'Principal and accrued yield credited to your wallet.');
            await loadAll();
          } catch (err: any) {
            Alert.alert('Error', err.response?.data?.message || 'Failed to redeem');
          } finally {
            setSubmitting(false);
          }
        },
      },
    ]);
  };

  const handleBrokerageTransfer = async () => {
    const amountUSD = Number(transferAmount);
    if (!amountUSD || amountUSD <= 0) {
      Alert.alert('Invalid amount', 'Enter a valid USD amount.');
      return;
    }
    try {
      setSubmitting(true);
      if (transferModal === 'fund') {
        await investmentApi.fundBrokerage(amountUSD);
        Alert.alert('Funded', `$${amountUSD.toFixed(2)} moved to brokerage cash.`);
      } else {
        await investmentApi.withdrawBrokerage(amountUSD);
        Alert.alert('Withdrawn', `$${amountUSD.toFixed(2)} moved to USD wallet.`);
      }
      setTransferModal(null);
      setTransferAmount('');
      await loadAll();
    } catch (err: any) {
      Alert.alert('Transfer Failed', err.response?.data?.message || 'Could not transfer funds');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!selectedAsset) return;
    const notionalUSD = Number(orderNotional);
    if (!notionalUSD || notionalUSD <= 0) {
      Alert.alert('Invalid amount', 'Enter a valid USD order amount.');
      return;
    }
    try {
      setSubmitting(true);
      await investmentApi.placeOrder({
        symbol: selectedAsset.symbol,
        side: orderSide,
        orderType: 'MARKET',
        notionalUSD,
      });
      Alert.alert('Order Submitted', `${orderSide} $${notionalUSD.toFixed(2)} of ${selectedAsset.symbol}`);
      setSelectedAsset(null);
      setOrderNotional('');
      await loadAll();
    } catch (err: any) {
      Alert.alert('Order Failed', err.response?.data?.message || 'Could not place order');
    } finally {
      setSubmitting(false);
    }
  };

  const fy = portfolio?.fixedYield;
  const brk = portfolio?.brokerage;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} />}
      >
        <View style={styles.header}>
          <Text style={[styles.title, { color: theme.text }]}>Investments</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            Fixed-yield vaults & US stocks/ETFs
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.card, { backgroundColor: theme.inputBg, borderColor: theme.primary }]}
          onPress={() => router.push('/sub/budget' as any)}
        >
          <View style={styles.cardHeader}>
            <View>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Salary Dispensing & Budget</Text>
              <Text style={[styles.metaText, { color: theme.textSecondary }]}>
                Automate daily/weekly salary payouts & emergency rules
              </Text>
            </View>
            <Feather name="chevron-right" size={20} color={theme.primary} />
          </View>
        </TouchableOpacity>

        {/* Portfolio Overview Card */}
        <View style={[styles.summaryCard, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder }]}>
          <View style={styles.summaryRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>NGN Fixed Yield</Text>
              <Text style={[styles.summaryValue, { color: theme.text }]}>
                ₦{((fy?.ngnPrincipal || 0) + (fy?.ngnYield || 0)).toLocaleString()}
              </Text>
              <Text style={styles.yieldBadge}>+₦{(fy?.ngnYield || 0).toLocaleString()} yield</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>USD Brokerage</Text>
              <Text style={[styles.summaryValue, { color: theme.text }]}>
                ${(brk?.totalValueUSD || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </Text>
              <Text
                style={[
                  styles.yieldBadge,
                  { color: (brk?.unrealizedPlUSD || 0) >= 0 ? '#16A34A' : '#DC2626' },
                ]}
              >
                {(brk?.unrealizedPlUSD || 0) >= 0 ? '+' : ''}${(brk?.unrealizedPlUSD || 0).toFixed(2)} P/L
              </Text>
            </View>
          </View>
        </View>

        {/* Segment Switcher */}
        <View style={[styles.segmentContainer, { backgroundColor: theme.inputBg }]}>
          <TouchableOpacity
            style={[styles.segmentBtn, activeTab === 'fixed' && { backgroundColor: theme.primary }]}
            onPress={() => setActiveTab('fixed')}
          >
            <Text style={[styles.segmentText, { color: activeTab === 'fixed' ? '#FFF' : theme.textSecondary }]}>
              Fixed Yield
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.segmentBtn, activeTab === 'brokerage' && { backgroundColor: theme.primary }]}
            onPress={() => setActiveTab('brokerage')}
          >
            <Text style={[styles.segmentText, { color: activeTab === 'brokerage' ? '#FFF' : theme.textSecondary }]}>
              Stocks & ETFs
            </Text>
          </TouchableOpacity>
        </View>

        {loading && !portfolio ? (
          <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 32 }} />
        ) : activeTab === 'fixed' ? (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Available Yield Plans</Text>
            {plans.map((plan) => (
              <TouchableOpacity
                key={plan.id}
                style={[styles.card, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder }]}
                onPress={() => setSelectedPlan(plan)}
              >
                <View style={styles.cardHeader}>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>{plan.name}</Text>
                  <View style={styles.apyPill}>
                    <Text style={styles.apyText}>{plan.annualYieldRate}% APY</Text>
                  </View>
                </View>
                {plan.description ? (
                  <Text style={[styles.cardDesc, { color: theme.textSecondary }]}>{plan.description}</Text>
                ) : null}
                <View style={styles.cardFooter}>
                  <Text style={[styles.metaText, { color: theme.textSecondary }]}>
                    {plan.lockDays === 0 ? 'Flexible' : `${plan.lockDays} Days Lock`} • Min {plan.currency}{' '}
                    {plan.minAmount.toLocaleString()}
                  </Text>
                  <Text style={{ color: theme.primary, fontWeight: '600', fontSize: 13 }}>Invest →</Text>
                </View>
              </TouchableOpacity>
            ))}

            <Text style={[styles.sectionTitle, { color: theme.text, marginTop: Spacing.lg }]}>
              Your Positions ({fy?.positions.length || 0})
            </Text>
            {(fy?.positions || []).length === 0 ? (
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                No active fixed-yield positions yet.
              </Text>
            ) : (
              fy?.positions.map((pos) => (
                <View
                  key={pos.id}
                  style={[styles.card, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder }]}
                >
                  <View style={styles.cardHeader}>
                    <Text style={[styles.cardTitle, { color: theme.text }]}>{pos.plan.name}</Text>
                    <Text style={[styles.statusBadge, { color: theme.primary }]}>{pos.status}</Text>
                  </View>
                  <Text style={[styles.metaText, { color: theme.textSecondary }]}>
                    Principal: {pos.currency} {pos.principal.toLocaleString()} • Yield: +{pos.currency}{' '}
                    {pos.accruedYield.toFixed(2)}
                  </Text>
                  {(pos.status === 'ACTIVE' || pos.status === 'MATURED') && (
                    <TouchableOpacity
                      style={[styles.redeemBtn, { borderColor: theme.primary }]}
                      onPress={() => handleRedeem(pos.id, pos.plan.name)}
                    >
                      <Text style={{ color: theme.primary, fontWeight: '600', fontSize: 13 }}>
                        Redeem to Wallet
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))
            )}
          </View>
        ) : (
          <View style={styles.section}>
            {/* Brokerage Cash Controls */}
            <View style={[styles.card, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder }]}>
              <View style={styles.cardHeader}>
                <View>
                  <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>
                    Brokerage Cash ({brk?.provider || 'MOCK'})
                  </Text>
                  <Text style={[styles.summaryValue, { color: theme.text }]}>
                    ${(brk?.cashBalanceUSD || 0).toFixed(2)} USD
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    style={[styles.smallBtn, { backgroundColor: theme.primary }]}
                    onPress={() => setTransferModal('fund')}
                  >
                    <Text style={styles.smallBtnText}>+ Fund</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.smallBtn, { backgroundColor: theme.inputBorder }]}
                    onPress={() => setTransferModal('withdraw')}
                  >
                    <Text style={[styles.smallBtnText, { color: theme.text }]}>Withdraw</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* Holdings */}
            {(brk?.holdings || []).length > 0 && (
              <>
                <Text style={[styles.sectionTitle, { color: theme.text, marginTop: Spacing.md }]}>
                  Your Holdings
                </Text>
                {brk?.holdings.map((h) => (
                  <View
                    key={h.id}
                    style={[styles.card, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder }]}
                  >
                    <View style={styles.cardHeader}>
                      <Text style={[styles.cardTitle, { color: theme.text }]}>
                        {h.symbol} ({h.quantity.toFixed(4)} sh)
                      </Text>
                      <Text style={[styles.cardTitle, { color: theme.text }]}>
                        ${h.marketValue.toFixed(2)}
                      </Text>
                    </View>
                    <Text style={[styles.metaText, { color: theme.textSecondary }]}>
                      Avg ${h.avgEntryPrice.toFixed(2)} • Now ${h.currentPrice.toFixed(2)}
                    </Text>
                  </View>
                ))}
              </>
            )}

            {/* Market Search */}
            <Text style={[styles.sectionTitle, { color: theme.text, marginTop: Spacing.md }]}>
              Trade US Stocks & ETFs
            </Text>
            <View
              style={[
                styles.searchBox,
                { backgroundColor: theme.inputBg, borderColor: theme.inputBorder },
              ]}
            >
              <Feather name="search" size={16} color={theme.textSecondary} />
              <TextInput
                style={[styles.searchInput, { color: theme.text }]}
                placeholder="Search symbol or company (e.g. AAPL, SPY)"
                placeholderTextColor={theme.textSecondary}
                value={searchQuery}
                onChangeText={setSearchQuery}
                onSubmitEditing={() => dispatch(searchBrokerageAssets(searchQuery))}
              />
            </View>

            {assets.map((asset) => (
              <TouchableOpacity
                key={asset.symbol}
                style={[styles.card, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder }]}
                onPress={() => {
                  setSelectedAsset(asset);
                  setOrderSide('BUY');
                }}
              >
                <View style={styles.cardHeader}>
                  <View>
                    <Text style={[styles.cardTitle, { color: theme.text }]}>{asset.symbol}</Text>
                    <Text style={[styles.metaText, { color: theme.textSecondary }]}>
                      {asset.name} • {asset.assetClass}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.cardTitle, { color: theme.text }]}>
                      ${asset.price.toFixed(2)}
                    </Text>
                    <Text
                      style={{
                        fontSize: 12,
                        color: asset.changePercent >= 0 ? '#16A34A' : '#DC2626',
                      }}
                    >
                      {asset.changePercent >= 0 ? '+' : ''}
                      {asset.changePercent.toFixed(2)}%
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Fixed-Yield Subscribe Modal */}
      <Modal visible={Boolean(selectedPlan)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.background }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>{selectedPlan?.name}</Text>
            <Text style={[styles.metaText, { color: theme.textSecondary, marginBottom: 12 }]}>
              {selectedPlan?.annualYieldRate}% APY • Min {selectedPlan?.currency}{' '}
              {selectedPlan?.minAmount.toLocaleString()}
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text },
              ]}
              keyboardType="numeric"
              placeholder={`Amount (${selectedPlan?.currency})`}
              placeholderTextColor={theme.textSecondary}
              value={planAmount}
              onChangeText={setPlanAmount}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setSelectedPlan(null)}>
                <Text style={{ color: theme.textSecondary }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={handleSubscribe}
                disabled={submitting}
              >
                <Text style={styles.primaryBtnText}>{submitting ? 'Processing...' : 'Confirm'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Brokerage Fund / Withdraw Modal */}
      <Modal visible={Boolean(transferModal)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.background }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              {transferModal === 'fund' ? 'Fund Brokerage (USD)' : 'Withdraw to USD Wallet'}
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text },
              ]}
              keyboardType="numeric"
              placeholder="Amount in USD"
              placeholderTextColor={theme.textSecondary}
              value={transferAmount}
              onChangeText={setTransferAmount}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setTransferModal(null)}>
                <Text style={{ color: theme.textSecondary }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={handleBrokerageTransfer}
                disabled={submitting}
              >
                <Text style={styles.primaryBtnText}>{submitting ? 'Processing...' : 'Submit'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Brokerage Order Modal */}
      <Modal visible={Boolean(selectedAsset)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.background }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              Trade {selectedAsset?.symbol} (${selectedAsset?.price.toFixed(2)})
            </Text>
            <View style={styles.sideRow}>
              {(['BUY', 'SELL'] as const).map((side) => (
                <TouchableOpacity
                  key={side}
                  style={[
                    styles.sideBtn,
                    {
                      backgroundColor: orderSide === side ? theme.primary : theme.inputBg,
                    },
                  ]}
                  onPress={() => setOrderSide(side)}
                >
                  <Text style={{ color: orderSide === side ? '#FFF' : theme.text, fontWeight: '600' }}>
                    {side}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={[
                styles.modalInput,
                { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text },
              ]}
              keyboardType="numeric"
              placeholder="Order amount in USD (e.g. 50)"
              placeholderTextColor={theme.textSecondary}
              value={orderNotional}
              onChangeText={setOrderNotional}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setSelectedAsset(null)}>
                <Text style={{ color: theme.textSecondary }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={handlePlaceOrder}
                disabled={submitting}
              >
                <Text style={styles.primaryBtnText}>
                  {submitting ? 'Placing...' : `${orderSide} Market`}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: Spacing.md, paddingBottom: Spacing.xxl },
  header: { marginBottom: Spacing.md },
  title: { fontSize: 26, fontWeight: '700' },
  subtitle: { fontSize: 14, marginTop: 2 },
  summaryCard: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  summaryRow: { flexDirection: 'row', gap: Spacing.md },
  summaryLabel: { fontSize: 12, fontWeight: '500' },
  summaryValue: { fontSize: 20, fontWeight: '700', marginTop: 4 },
  yieldBadge: { fontSize: 12, fontWeight: '600', color: '#16A34A', marginTop: 2 },
  segmentContainer: {
    flexDirection: 'row',
    borderRadius: Radius.md,
    padding: 4,
    marginBottom: Spacing.md,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.sm,
    alignItems: 'center',
  },
  segmentText: { fontSize: 14, fontWeight: '600' },
  section: { gap: Spacing.sm },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  card: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  cardDesc: { fontSize: 13, marginTop: 6, lineHeight: 18 },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
  },
  apyPill: {
    backgroundColor: 'rgba(255, 140, 0, 0.14)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  apyText: { color: '#FF8C00', fontSize: 12, fontWeight: '700' },
  metaText: { fontSize: 12, marginTop: 4 },
  statusBadge: { fontSize: 12, fontWeight: '700' },
  redeemBtn: {
    marginTop: 10,
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingVertical: 8,
    alignItems: 'center',
  },
  emptyText: { fontSize: 13, fontStyle: 'italic' },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.sm },
  smallBtnText: { color: '#FFF', fontSize: 12, fontWeight: '600' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    marginBottom: Spacing.sm,
  },
  searchInput: { flex: 1, paddingVertical: 10, paddingHorizontal: 8, fontSize: 14 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: Spacing.md,
  },
  modalCard: { borderRadius: Radius.lg, padding: Spacing.lg },
  modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  modalInput: {
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: Spacing.md,
  },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12 },
  cancelBtn: { paddingHorizontal: 16, paddingVertical: 12 },
  primaryBtn: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: Radius.md },
  primaryBtnText: { color: '#FFF', fontWeight: '700' },
  sideRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  sideBtn: { flex: 1, paddingVertical: 10, borderRadius: Radius.sm, alignItems: 'center' },
});
