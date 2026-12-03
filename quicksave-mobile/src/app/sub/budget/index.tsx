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
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { Colors, Radius, Spacing } from '@/theme/Colors';
import { SalaryPlan, budgetApi } from '@/api/budgetApi';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function BudgetSalaryScreen() {
  const router = useRouter();
  const colorScheme = useColorScheme();
  const theme = colorScheme === 'dark' ? Colors.dark : Colors.light;

  const [plans, setPlans] = useState<SalaryPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Create plan modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('Monthly Salary Plan');
  const [salary, setSalary] = useState('');
  const [frequency, setFrequency] = useState<'DAILY' | 'WEEKLY'>('DAILY');
  const [dailyExp, setDailyExp] = useState('');
  const [allowedDays, setAllowedDays] = useState<number[]>([1, 5]);
  const [foodPct, setFoodPct] = useState('35');
  const [transportPct, setTransportPct] = useState('20');
  const [billsPct, setBillsPct] = useState('25');

  // Emergency withdraw modal
  const [emgPlan, setEmgPlan] = useState<SalaryPlan | null>(null);
  const [emgAmount, setEmgAmount] = useState('');
  const [emgReason, setEmgReason] = useState('');

  // Log expense modal
  const [expPlan, setExpPlan] = useState<SalaryPlan | null>(null);
  const [expCategoryId, setExpCategoryId] = useState<string | undefined>(undefined);
  const [expAmount, setExpAmount] = useState('');
  const [expDesc, setExpDesc] = useState('');

  const loadPlans = useCallback(async () => {
    try {
      const res = await budgetApi.getMyPlans();
      setPlans(res.data.data || []);
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to load salary plans');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadPlans();
    setRefreshing(false);
  };

  const toggleDay = (day: number) => {
    setAllowedDays((prev) =>
      prev.includes(day) ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev) : [...prev, day]
    );
  };

  const handleCreatePlan = async () => {
    const monthlySalary = Number(salary);
    if (!monthlySalary || monthlySalary <= 0) {
      Alert.alert('Invalid salary', 'Enter a valid monthly salary amount.');
      return;
    }

    const categories = [
      { name: 'Food & Groceries', percentage: Number(foodPct) || 0 },
      { name: 'Transport', percentage: Number(transportPct) || 0 },
      { name: 'Bills & Utilities', percentage: Number(billsPct) || 0 },
    ].filter((c) => c.percentage > 0);

    try {
      setSubmitting(true);
      await budgetApi.createPlan({
        title: title.trim() || 'Monthly Salary Plan',
        monthlySalary,
        currency: 'NGN',
        dispenseFrequency: frequency,
        dailyExpenditureLimit: Number(dailyExp) || 0,
        allowedWithdrawalDays: allowedDays,
        categories,
      });
      Alert.alert('Created', 'Salary locked and automated dispensing scheduled.');
      setCreateOpen(false);
      setSalary('');
      setDailyExp('');
      await loadPlans();
    } catch (err: any) {
      Alert.alert('Failed', err.response?.data?.message || 'Could not create salary plan');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmergencyWithdraw = async () => {
    if (!emgPlan) return;
    const amount = Number(emgAmount);
    if (!amount || amount <= 0 || emgReason.trim().length < 5) {
      Alert.alert('Invalid input', 'Enter a valid amount and emergency reason (min 5 chars).');
      return;
    }
    try {
      setSubmitting(true);
      await budgetApi.emergencyWithdraw(emgPlan.id, { amount, reason: emgReason.trim() });
      Alert.alert('Disbursed', 'Emergency funds credited to your wallet.');
      setEmgPlan(null);
      setEmgAmount('');
      setEmgReason('');
      await loadPlans();
    } catch (err: any) {
      Alert.alert('Withdrawal Blocked', err.response?.data?.message || 'Cannot withdraw today');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogExpense = async () => {
    if (!expPlan) return;
    const amount = Number(expAmount);
    if (!amount || amount <= 0) {
      Alert.alert('Invalid amount', 'Enter a valid expense amount.');
      return;
    }
    try {
      setSubmitting(true);
      await budgetApi.logExpense(expPlan.id, {
        categoryId: expCategoryId,
        amount,
        description: expDesc.trim() || undefined,
      });
      Alert.alert('Logged', 'Expense recorded against your budget.');
      setExpPlan(null);
      setExpAmount('');
      setExpDesc('');
      await loadPlans();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to log expense');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} />}
      >
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Feather name="arrow-left" size={22} color={theme.text} />
          </TouchableOpacity>
          <Text style={[styles.title, { color: theme.text }]}>Budget & Salary</Text>
          <TouchableOpacity
            style={[styles.newBtn, { backgroundColor: theme.primary }]}
            onPress={() => setCreateOpen(true)}
          >
            <Text style={styles.newBtnText}>+ Lock Salary</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
          Lock your monthly salary, automate daily or weekly payouts from your budget, and restrict
          withdrawals to emergencies on your chosen days.
        </Text>

        {loading ? (
          <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 32 }} />
        ) : plans.length === 0 ? (
          <View style={[styles.card, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>No active salary plan</Text>
            <Text style={[styles.metaText, { color: theme.textSecondary }]}>
              Tap &ldquo;+ Lock Salary&rdquo; to set up your monthly budget and automated disbursements.
            </Text>
          </View>
        ) : (
          plans.map((plan) => {
            const cycleAmount = Number(((plan.monthlySalary * plan.dispensePercentage) / 100).toFixed(2));
            return (
              <View
                key={plan.id}
                style={[styles.card, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder }]}
              >
                <View style={styles.rowBetween}>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>{plan.title}</Text>
                  <Text style={[styles.badge, { color: theme.primary }]}>{plan.status}</Text>
                </View>

                <Text style={[styles.bigAmount, { color: theme.text }]}>
                  {plan.currency} {plan.remainingBalance.toLocaleString()}
                  <Text style={[styles.metaText, { color: theme.textSecondary }]}>
                    {' '}
                    / {plan.monthlySalary.toLocaleString()} left
                  </Text>
                </Text>

                <Text style={[styles.metaText, { color: theme.textSecondary }]}>
                  Dispenses {plan.dispensePercentage}% ({plan.currency} {cycleAmount.toLocaleString()}) •{' '}
                  {plan.dispenseFrequency}
                </Text>
                <Text style={[styles.metaText, { color: theme.textSecondary }]}>
                  Emergency withdrawal days: {plan.allowedWithdrawalDays.map((d) => DAYS[d]).join(', ')}
                </Text>

                {plan.categories.length > 0 && (
                  <View style={styles.catList}>
                    {plan.categories.map((cat) => {
                      const pct = Math.min(100, (cat.spentAmount / (cat.allocatedAmount || 1)) * 100);
                      return (
                        <View key={cat.id} style={styles.catItem}>
                          <View style={styles.rowBetween}>
                            <Text style={[styles.catName, { color: theme.text }]}>
                              {cat.name} ({cat.percentage}%)
                            </Text>
                            <Text style={[styles.metaText, { color: theme.textSecondary }]}>
                              {cat.spentAmount.toLocaleString()} / {cat.allocatedAmount.toLocaleString()}
                            </Text>
                          </View>
                          <View style={[styles.progressBg, { backgroundColor: theme.inputBorder }]}>
                            <View
                              style={[
                                styles.progressFill,
                                { width: `${pct}%`, backgroundColor: pct >= 90 ? '#DC2626' : theme.primary },
                              ]}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}

                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[styles.outlineBtn, { borderColor: theme.primary }]}
                    onPress={() => {
                      setExpPlan(plan);
                      setExpCategoryId(plan.categories[0]?.id);
                    }}
                  >
                    <Text style={{ color: theme.primary, fontWeight: '600', fontSize: 12 }}>
                      Log Expense
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.outlineBtn, { borderColor: '#DC2626' }]}
                    onPress={() => setEmgPlan(plan)}
                  >
                    <Text style={{ color: '#DC2626', fontWeight: '600', fontSize: 12 }}>
                      Emergency Withdraw
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Create Salary Plan Modal */}
      <Modal visible={createOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
            <View style={[styles.modalCard, { backgroundColor: theme.background }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>New Salary Dispensing Plan</Text>

              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
                placeholder="Plan Title"
                placeholderTextColor={theme.textSecondary}
                value={title}
                onChangeText={setTitle}
              />
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
                placeholder="Monthly Salary (NGN)"
                placeholderTextColor={theme.textSecondary}
                keyboardType="numeric"
                value={salary}
                onChangeText={setSalary}
              />
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
                placeholder="Daily Expenditure Limit (NGN)"
                placeholderTextColor={theme.textSecondary}
                keyboardType="numeric"
                value={dailyExp}
                onChangeText={setDailyExp}
              />

              <View style={styles.freqRow}>
                {(['DAILY', 'WEEKLY'] as const).map((f) => (
                  <TouchableOpacity
                    key={f}
                    style={[
                      styles.freqBtn,
                      { backgroundColor: frequency === f ? theme.primary : theme.inputBg },
                    ]}
                    onPress={() => setFrequency(f)}
                  >
                    <Text style={{ color: frequency === f ? '#FFF' : theme.text, fontWeight: '600' }}>
                      {f}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.metaText, { color: theme.textSecondary, marginBottom: 6 }]}>
                Allowed Emergency Withdrawal Days
              </Text>
              <View style={styles.daysRow}>
                {DAYS.map((d, idx) => {
                  const selected = allowedDays.includes(idx);
                  return (
                    <TouchableOpacity
                      key={d}
                      style={[
                        styles.dayChip,
                        { backgroundColor: selected ? theme.primary : theme.inputBg },
                      ]}
                      onPress={() => toggleDay(idx)}
                    >
                      <Text style={{ color: selected ? '#FFF' : theme.text, fontSize: 11, fontWeight: '600' }}>
                        {d}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.metaText, { color: theme.textSecondary, marginVertical: 6 }]}>
                Budget Split (%) — Food / Transport / Bills
              </Text>
              <View style={styles.freqRow}>
                <TextInput
                  style={[styles.inputSmall, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
                  keyboardType="numeric"
                  value={foodPct}
                  onChangeText={setFoodPct}
                  placeholder="Food %"
                />
                <TextInput
                  style={[styles.inputSmall, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
                  keyboardType="numeric"
                  value={transportPct}
                  onChangeText={setTransportPct}
                  placeholder="Trans %"
                />
                <TextInput
                  style={[styles.inputSmall, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
                  keyboardType="numeric"
                  value={billsPct}
                  onChangeText={setBillsPct}
                  placeholder="Bills %"
                />
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setCreateOpen(false)}>
                  <Text style={{ color: theme.textSecondary }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                  onPress={handleCreatePlan}
                  disabled={submitting}
                >
                  <Text style={styles.primaryBtnText}>{submitting ? 'Saving...' : 'Lock Salary'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* Emergency Withdrawal Modal */}
      <Modal visible={Boolean(emgPlan)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.background }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Emergency Withdrawal</Text>
            <Text style={[styles.metaText, { color: theme.textSecondary, marginBottom: 10 }]}>
              Allowed days: {emgPlan?.allowedWithdrawalDays.map((d) => DAYS[d]).join(', ')}
            </Text>
            <TextInput
              style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
              keyboardType="numeric"
              placeholder="Amount"
              placeholderTextColor={theme.textSecondary}
              value={emgAmount}
              onChangeText={setEmgAmount}
            />
            <TextInput
              style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
              placeholder="Emergency reason (required)"
              placeholderTextColor={theme.textSecondary}
              value={emgReason}
              onChangeText={setEmgReason}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setEmgPlan(null)}>
                <Text style={{ color: theme.textSecondary }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: '#DC2626' }]}
                onPress={handleEmergencyWithdraw}
                disabled={submitting}
              >
                <Text style={styles.primaryBtnText}>{submitting ? 'Processing...' : 'Withdraw'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Log Expense Modal */}
      <Modal visible={Boolean(expPlan)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.background }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Log Daily Expense</Text>
            <TextInput
              style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
              keyboardType="numeric"
              placeholder="Amount spent"
              placeholderTextColor={theme.textSecondary}
              value={expAmount}
              onChangeText={setExpAmount}
            />
            <TextInput
              style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
              placeholder="Description (e.g. Lunch, Fuel)"
              placeholderTextColor={theme.textSecondary}
              value={expDesc}
              onChangeText={setExpDesc}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setExpPlan(null)}>
                <Text style={{ color: theme.textSecondary }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={handleLogExpense}
                disabled={submitting}
              >
                <Text style={styles.primaryBtnText}>{submitting ? 'Saving...' : 'Save Expense'}</Text>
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
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  backBtn: { padding: 6 },
  title: { fontSize: 20, fontWeight: '700' },
  newBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.sm },
  newBtnText: { color: '#FFF', fontWeight: '700', fontSize: 12 },
  subtitle: { fontSize: 13, marginBottom: Spacing.md, lineHeight: 18 },
  card: { borderRadius: Radius.lg, borderWidth: 1, padding: Spacing.md, marginBottom: Spacing.md },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  badge: { fontSize: 11, fontWeight: '700' },
  bigAmount: { fontSize: 22, fontWeight: '700', marginTop: 6 },
  metaText: { fontSize: 12, marginTop: 4 },
  catList: { marginTop: 12, gap: 10 },
  catItem: { gap: 4 },
  catName: { fontSize: 13, fontWeight: '600' },
  progressBg: { height: 6, borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 4 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  outlineBtn: { flex: 1, borderWidth: 1, borderRadius: Radius.sm, paddingVertical: 8, alignItems: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: Spacing.md },
  modalCard: { borderRadius: Radius.lg, padding: Spacing.lg },
  modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 12 },
  input: { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 10 },
  inputSmall: { flex: 1, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13 },
  freqRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  freqBtn: { flex: 1, paddingVertical: 10, borderRadius: Radius.sm, alignItems: 'center' },
  daysRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  dayChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.sm },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 8 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 10 },
  primaryBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: Radius.md },
  primaryBtnText: { color: '#FFF', fontWeight: '700' },
});
