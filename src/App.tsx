import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, signOutUser } from './lib/firebase';
import {
  AccountInput,
  AuditLogInput,
  ChallanInput,
  ChequeInput,
  CustomerDepositInput,
  EstimateInput,
  JournalEntryInput,
  MultiSaleHeaderInput,
  MultiSaleLineInput,
  PaymentInput,
  PayrollRunInput,
  ProductInput,
  PurchaseInput,
  PurchaseReturnInput,
  RecurringInvoiceInput,
  SalesReturnInput,
  StaffAdvanceInput,
  StaffInput,
  StockAdjustmentInput,
  TaxPaymentInput,
  TdsEntryInput,
  applyCustomerDeposit,
  batchImportCustomers,
  batchImportExpenses,
  batchImportProducts,
  batchImportPurchases,
  batchImportSales,
  batchImportSuppliers,
  createAuditLog,
  createAccount,
  createChallan,
  createCheque,
  createCustomer,
  createCustomerDeposit,
  createEstimate,
  createExpense,
  createJournalEntry,
  createMultiItemSale,
  createPayment,
  createPayrollRun,
  createProduct,
  createPurchase,
  createPurchaseReturn,
  createRecurringInvoice,
  createSalesReturn,
  createStaffAdvance,
  createStaffMember,
  createStockAdjustment,
  createSupplier,
  createTaxPayment,
  createTdsEntry,
  deleteAccount,
  deleteChallan,
  deleteCheque,
  deleteCustomer,
  deleteCustomerDeposit,
  deleteEstimate,
  deleteExpense,
  deleteJournalEntry,
  deletePayment,
  deletePayrollRun,
  deleteProduct,
  deletePurchase,
  deletePurchaseReturn,
  deleteRecurringInvoice,
  deleteSale,
  deleteSalesReturn,
  deleteStaffAdvance,
  deleteStaffMember,
  deleteStockAdjustment,
  deleteSupplier,
  deleteTaxPayment,
  deleteTdsEntry,
  ensureShopProfile,
  fetchAllWorkbookData,
  fetchBillTemplate,
  refundCustomerDeposit,
  saveBillTemplate,
  saveScratchCell,
  seedSampleRetailData,
  transferBetweenAccounts,
  updateChallanStatus,
  updateChequeStatus,
  updateCustomer,
  updateEstimateStatus,
  updateExpense,
  updatePayrollRunStatus,
  updateProduct,
  updatePurchaseStatus,
  updateRecurringInvoice,
  updateSaleStatus,
  updateShopSettings,
  updateStaffAdvanceStatus,
  updateStaffMember,
  updateSupplier,
} from './lib/erpService';
import { exportFullWorkbook } from './lib/excelIO';
import {
  buildWorkbookBackupPayload,
  downloadWorkbookBackupJson,
  restoreWorkbookBackupToFirestore,
} from './lib/workbookBackup';
import {
  Account,
  AuditLog,
  BillTemplate,
  Cheque,
  ChequeStatus,
  CurrencyCode,
  Customer,
  CustomerDeposit,
  DEFAULT_SHOP_PREFS,
  DeliveryChallan,
  Estimate,
  Expense,
  JournalEntry,
  RecurringInvoice,
  PartyType,
  Payment,
  PaymentDirection,
  PaymentMethod,
  PaymentStatus,
  PayrollRun,
  Product,
  Purchase,
  PurchaseReturn,
  PurchaseStatus,
  ROLE_ALLOWED_SHEETS,
  Sale,
  SalesReturn,
  SaleStatus,
  ScratchCell,
  SheetId,
  ShopPrefs,
  ShopProfile,
  StaffAdvance,
  StaffMember,
  StaffRole,
  StockAdjustment,
  Supplier,
  TaxPayment,
  TdsEntry,
  computeMetrics,
  createDefaultBillTemplate,
  formatMoney,
  makeSafeId,
  todayIso,
} from './types/erp';
import {
  OfflineQueuedSale,
  SplitPaymentLeg,
  enqueueOfflineSale,
  isLikelyOfflineError,
  loadOfflineQueue,
  loadOfflineSnapshot,
  removeOfflineSale,
  saveOfflineSnapshot,
} from './lib/offlineQueue';
import {
  DEFAULT_RESTOCK_SETTINGS,
  RestockReminderLog,
  RestockReminderSettings,
  groupLowStockBySupplier,
  isSupplierReminderDue,
  loadRestockLogs,
  loadRestockSettings,
  saveRestockLogs,
  saveRestockSettings,
} from './lib/restockReminders';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { WorkbookShell } from './components/WorkbookShell';
import { ActiveCellInfo } from './components/SpreadsheetGrid';
import { DashboardView } from './components/DashboardView';
import { DaybookSheet } from './components/DaybookSheet';
import { ReportsView } from './components/ReportsView';
import { IrdRegisterSheet } from './components/IrdRegisterSheet';
import { PosView } from './components/PosView';
import { InventorySheet } from './components/InventorySheet';
import { NewSaleModal, SalesSheet } from './components/SalesSheet';
import { EstimatesSheet } from './components/EstimatesSheet';
import { ChallansSheet } from './components/ChallansSheet';
import { RecurringSheet } from './components/RecurringSheet';
import { PurchasesSheet } from './components/PurchasesSheet';
import { ExpensesSheet } from './components/ExpensesSheet';
import { CustomersSheet, SuppliersSheet } from './components/PartiesSheet';
import { PaymentsSheet, RecordPaymentModal } from './components/PaymentsSheet';
import { ChequesSheet } from './components/ChequesSheet';
import { DepositsSheet } from './components/DepositsSheet';
import { AccountsSheet } from './components/AccountsSheet';
import { JournalsSheet } from './components/JournalsSheet';
import { PartyLedgerModal } from './components/PartyLedgerModal';
import { BillDesignerSheet } from './components/BillDesignerSheet';
import { StorefrontBuilderSheet } from './components/StorefrontBuilderSheet';
import { OnlineOrdersSheet } from './components/OnlineOrdersSheet';
import { PublicWebShop } from './components/PublicWebShop';
import { FormulaSheet } from './components/FormulaSheet';
import { StaffRolesSheet } from './components/StaffRolesSheet';
import { ExcelImportModal } from './components/ExcelImportModal';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { OpsAlertItem } from './components/OpsAlertsBell';
import { SettingsModal } from './components/SettingsModal';
import { AuditLogModal } from './components/AuditLogModal';
import { RolePinModal } from './components/RolePinModal';
import { RestockRemindersModal } from './components/RestockRemindersModal';
import { SmsRemindersModal } from './components/SmsRemindersModal';
import { SaasAdminPanel } from './components/SaasAdminPanel';
import { LanguageProvider } from './context/LanguageContext';
import { SaasTenant, daysUntilIso } from './types/saas';
import { checkIsSuperAdmin, syncOwnTenantTelemetry } from './lib/saasService';
import {
  CreateSmsLogInput,
  DEFAULT_SMS_SETTINGS,
  SmsReminderLog,
  SmsReminderSettings,
  clearAllSmsLogs,
  computeOverdueCustomers,
  deleteSmsLog,
  fetchSmsLogs,
  fetchSmsSettings,
  recordSmsLogs,
  saveSmsSettings,
} from './lib/smsReminders';
import {
  OnlineOrder,
  OnlineOrderStatus,
  StorefrontDraft,
} from './types/storefront';
import {
  deleteOnlineOrder,
  fetchStorefrontDraft,
  publishStorefront,
  saveStorefrontDraft,
  subscribeOwnerOnlineOrders,
  unpublishStorefront,
  updateOnlineOrderStatus,
} from './lib/storefrontService';

const PREFS_KEY = 'ledgersheet_prefs_v1';
const ROLE_KEY = 'ledgersheet_active_role_v1';

function loadPrefs(): ShopPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_SHOP_PREFS;
    return { ...DEFAULT_SHOP_PREFS, ...(JSON.parse(raw) as Partial<ShopPrefs>) };
  } catch {
    return DEFAULT_SHOP_PREFS;
  }
}

function loadActiveRole(): StaffRole {
  try {
    const raw = localStorage.getItem(ROLE_KEY) as StaffRole | null;
    if (raw && ROLE_ALLOWED_SHEETS[raw]) return raw;
  } catch {
    // Ignore storage issues
  }
  return 'Owner';
}

function RetailErpApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  const [profile, setProfile] = useState<ShopProfile | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [salesReturns, setSalesReturns] = useState<SalesReturn[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [purchaseReturns, setPurchaseReturns] = useState<PurchaseReturn[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [cheques, setCheques] = useState<Cheque[]>([]);
  const [deposits, setDeposits] = useState<CustomerDeposit[]>([]);
  const [challans, setChallans] = useState<DeliveryChallan[]>([]);
  const [recurring, setRecurring] = useState<RecurringInvoice[]>([]);
  const [estimates, setEstimates] = useState<Estimate[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [stockAdjustments, setStockAdjustments] = useState<StockAdjustment[]>([]);
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [staffAdvances, setStaffAdvances] = useState<StaffAdvance[]>([]);
  const [payrollRuns, setPayrollRuns] = useState<PayrollRun[]>([]);
  const [tdsEntries, setTdsEntries] = useState<TdsEntry[]>([]);
  const [taxPayments, setTaxPayments] = useState<TaxPayment[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [scratchCells, setScratchCells] = useState<ScratchCell[]>([]);
  const [billTemplate, setBillTemplate] = useState<BillTemplate>(() => createDefaultBillTemplate());
  const [storefrontDraft, setStorefrontDraft] = useState<StorefrontDraft | null>(null);
  const [onlineOrders, setOnlineOrders] = useState<OnlineOrder[]>([]);

  const [prefs, setPrefs] = useState<ShopPrefs>(loadPrefs);
  const [activeRole, setActiveRole] = useState<StaffRole>(loadActiveRole);
  const [pendingRoleUnlock, setPendingRoleUnlock] = useState<StaffRole | null>(null);
  const [activeSheet, setActiveSheet] = useState<SheetId>('dashboard');
  const [activeCell, setActiveCell] = useState<ActiveCellInfo | null>(null);

  const [showImport, setShowImport] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [showNewSale, setShowNewSale] = useState(false);
  const [paymentModal, setPaymentModal] = useState<{
    type: PaymentDirection;
    partyType?: PartyType;
    partyId?: string;
    partyName?: string;
  } | null>(null);
  const [ledgerModal, setLedgerModal] = useState<{
    partyType: PartyType;
    partyId: string;
  } | null>(null);

  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedSale[]>([]);
  const [offlineSyncing, setOfflineSyncing] = useState(false);
  const [showRestockReminders, setShowRestockReminders] = useState(false);
  const [restockSettings, setRestockSettings] = useState<RestockReminderSettings>(DEFAULT_RESTOCK_SETTINGS);
  const [restockLogs, setRestockLogs] = useState<RestockReminderLog[]>([]);
  const [showSmsReminders, setShowSmsReminders] = useState(false);
  const [smsSettings, setSmsSettings] = useState<SmsReminderSettings>(DEFAULT_SMS_SETTINGS);
  const [smsLogs, setSmsLogs] = useState<SmsReminderLog[]>([]);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [ownTenant, setOwnTenant] = useState<SaasTenant | null>(null);
  const syncingRef = useRef(false);
  const telemetrySyncedRef = useRef<string | null>(null);
  const smsPromptedRef = useRef<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadWorkbook = useCallback(async (u: User) => {
    setLoadingData(true);
    try {
      const shop = await ensureShopProfile(u.uid, u.displayName);
      setProfile(shop);
      const [data, savedBill, savedSmsSettings, savedSmsLogs] = await Promise.all([
        fetchAllWorkbookData(u.uid),
        fetchBillTemplate(u.uid, shop.shopName),
        fetchSmsSettings(u.uid).catch(() => DEFAULT_SMS_SETTINGS),
        fetchSmsLogs(u.uid).catch(() => [] as SmsReminderLog[]),
      ]);
      const savedDraft = await fetchStorefrontDraft(u.uid, shop.shopName, savedBill);
      setProducts(data.products);
      setSales(data.sales);
      setSalesReturns(data.salesReturns);
      setPurchases(data.purchases);
      setPurchaseReturns(data.purchaseReturns);
      setExpenses(data.expenses);
      setCustomers(data.customers);
      setSuppliers(data.suppliers);
      setPayments(data.payments);
      setCheques(data.cheques);
      setDeposits(data.deposits);
      setChallans(data.challans);
      setRecurring(data.recurring);
      setEstimates(data.estimates);
      setAccounts(data.accounts);
      setStockAdjustments(data.stockAdjustments);
      setJournals(data.journals);
      setStaffAdvances(data.staffAdvances);
      setPayrollRuns(data.payrollRuns);
      setTdsEntries(data.tdsEntries);
      setTaxPayments(data.taxPayments);
      setAuditLogs(data.auditLogs);
      setStaff(data.staff);
      setScratchCells(data.scratchCells);
      setBillTemplate(savedBill);
      setStorefrontDraft(savedDraft);
      setSmsSettings(savedSmsSettings);
      setSmsLogs(savedSmsLogs);
      saveOfflineSnapshot(u.uid, {
        profile: shop,
        billTemplate: savedBill,
        products: data.products,
        customers: data.customers,
        accounts: data.accounts,
      });
    } catch (err) {
      const snap = loadOfflineSnapshot(u.uid);
      if (snap && isLikelyOfflineError(err)) {
        if (snap.profile) setProfile(snap.profile);
        if (snap.billTemplate) setBillTemplate(snap.billTemplate);
        setProducts(snap.products ?? []);
        setCustomers(snap.customers ?? []);
        setAccounts(snap.accounts ?? []);
        notify('अफलाइन क्यासबाट डेटा लोड भयो।');
      } else {
        throw err;
      }
    } finally {
      setLoadingData(false);
    }
  }, [notify]);

  useEffect(() => {
    if (authReady && user) {
      setOfflineQueue(loadOfflineQueue(user.uid));
      setRestockSettings(loadRestockSettings(user.uid));
      setRestockLogs(loadRestockLogs(user.uid));
      checkIsSuperAdmin(user.uid, user.email, user.emailVerified).then(setIsSuperAdmin);
      loadWorkbook(user);
    } else if (authReady && !user) {
      setProfile(null);
      setProducts([]);
      setSales([]);
      setSalesReturns([]);
      setPurchases([]);
      setPurchaseReturns([]);
      setExpenses([]);
      setCustomers([]);
      setSuppliers([]);
      setPayments([]);
      setCheques([]);
      setDeposits([]);
      setChallans([]);
      setRecurring([]);
      setEstimates([]);
      setAccounts([]);
      setStockAdjustments([]);
      setJournals([]);
      setStaffAdvances([]);
      setPayrollRuns([]);
      setTdsEntries([]);
      setTaxPayments([]);
      setAuditLogs([]);
      setStaff([]);
      setScratchCells([]);
      setStorefrontDraft(null);
      setOnlineOrders([]);
      setOfflineQueue([]);
      setRestockSettings(DEFAULT_RESTOCK_SETTINGS);
      setRestockLogs([]);
      setShowRestockReminders(false);
      setSmsSettings(DEFAULT_SMS_SETTINGS);
      setSmsLogs([]);
      setShowSmsReminders(false);
      setIsSuperAdmin(false);
      setOwnTenant(null);
      telemetrySyncedRef.current = null;
      smsPromptedRef.current = null;
    }
  }, [authReady, user, loadWorkbook]);

  // Keep offline POS snapshot fresh as products/customers/accounts change
  useEffect(() => {
    if (!user || loadingData || !profile) return;
    if (products.length === 0 && customers.length === 0 && accounts.length === 0) return;
    saveOfflineSnapshot(user.uid, {
      profile,
      billTemplate,
      products,
      customers,
      accounts,
    });
  }, [user, loadingData, profile, billTemplate, products, customers, accounts]);

  // One-time-per-session lightweight SaaS tenant registration / usage telemetry sync
  useEffect(() => {
    if (!authReady || !user || loadingData || !profile) return;
    if (telemetrySyncedRef.current === user.uid) return;
    telemetrySyncedRef.current = user.uid;
    syncOwnTenantTelemetry({
      uid: user.uid,
      shopName: profile.shopName,
      ownerEmail: user.email ?? '',
      storefrontSlug: storefrontDraft?.slug ?? '',
      skuCount: products.length,
      invoiceCount: new Set(sales.map((s) => s.invoiceNo)).size,
    }).then((tn) => {
      if (tn) setOwnTenant(tn);
    });
  }, [authReady, user, loadingData, profile, storefrontDraft?.slug, products.length, sales]);

  const syncOfflineQueue = useCallback(async () => {
    if (!user || syncingRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const pending = loadOfflineQueue(user.uid);
    if (pending.length === 0) {
      setOfflineQueue([]);
      return;
    }
    syncingRef.current = true;
    setOfflineSyncing(true);
    let syncedCount = 0;
    try {
      const productsById = new Map(products.map((p) => [p.id, p]));
      const customersById = new Map(customers.map((c) => [c.id, c]));
      const accountsById = new Map(accounts.map((a) => [a.id, a]));

      for (const item of pending) {
        try {
          const linkedCustomer = item.linkedCustomerId
            ? customersById.get(item.linkedCustomerId)
            : item.linkedCustomerName
            ? customers.find((c) => c.name === item.linkedCustomerName)
            : undefined;
          const linkedAccount = item.linkedAccountId
            ? accountsById.get(item.linkedAccountId)
            : undefined;
          const accountDeposits = item.accountDeposits
            ?.map((d) => {
              const acc = accountsById.get(d.accountId);
              return acc ? { account: acc, amount: d.amount } : null;
            })
            .filter((x): x is { account: Account; amount: number } => Boolean(x));

          const res = await createMultiItemSale(user.uid, item.header, item.lines, {
            productsById,
            linkedCustomer,
            linkedAccount,
            accountDeposits,
          });

          // Reflect latest synced stock & balances in our local maps for subsequent queued bills
          for (const [pid, delta] of Object.entries(res.stockDeltas)) {
            const existingProd = productsById.get(pid);
            if (existingProd) {
              productsById.set(pid, {
                ...existingProd,
                stockQty: Math.max(0, Math.round((existingProd.stockQty - delta) * 100) / 100),
              });
            }
          }
          if (linkedCustomer && res.customerNextBalance !== undefined) {
            customersById.set(linkedCustomer.id, {
              ...linkedCustomer,
              balanceDue: res.customerNextBalance,
            });
          }
          if (res.accountNextBalances) {
            for (const [accId, nextBal] of Object.entries(res.accountNextBalances)) {
              const existingAcc = accountsById.get(accId);
              if (existingAcc) accountsById.set(accId, { ...existingAcc, balance: nextBal });
            }
          }

          const remaining = removeOfflineSale(user.uid, item.id);
          setOfflineQueue(remaining);
          // Replace optimistic offline rows with real synced rows
          setSales((prev) => {
            const withoutOptimistic = prev.filter((s) => !s.id.startsWith(`off_${item.id}_`));
            return [...res.sales, ...withoutOptimistic];
          });
          syncedCount += 1;
        } catch (err) {
          if (isLikelyOfflineError(err)) {
            break;
          }
          // Skip blocking queue on non-network validation errors
          break;
        }
      }

      if (syncedCount > 0) {
        setProducts(Array.from(productsById.values()).sort((a, b) => a.sku.localeCompare(b.sku)));
        setCustomers(Array.from(customersById.values()).sort((a, b) => a.name.localeCompare(b.name)));
        setAccounts(Array.from(accountsById.values()).sort((a, b) => a.name.localeCompare(b.name)));
        notify(`${syncedCount} वटा अफलाइन बिल सिंक भयो।`);
      }
    } finally {
      syncingRef.current = false;
      setOfflineSyncing(false);
    }
  }, [user, products, customers, accounts, notify]);

  useEffect(() => {
    if (!authReady || !user || loadingData) return;
    const handleOnline = () => {
      syncOfflineQueue();
    };
    window.addEventListener('online', handleOnline);
    if (navigator.onLine && offlineQueue.length > 0) {
      syncOfflineQueue();
    }
    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, [authReady, user, loadingData, offlineQueue.length, syncOfflineQueue]);

  // Live bounded listener for incoming storefront orders when slug is active
  const activeSfSlug = storefrontDraft?.slug || '';
  const activeSfOwner = user?.uid || '';
  const activeSfPublished = Boolean(storefrontDraft?.isPublished);
  useEffect(() => {
    if (!authReady || !activeSfOwner || !activeSfSlug || !activeSfPublished) {
      setOnlineOrders([]);
      return;
    }
    return subscribeOwnerOnlineOrders(activeSfSlug, activeSfOwner, setOnlineOrders);
  }, [authReady, activeSfOwner, activeSfSlug, activeSfPublished]);

  useEffect(() => {
    setActiveCell(null);
  }, [activeSheet]);

  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearch(true);
        return;
      }
      if (e.key === '/' && !e.metaKey && !e.ctrlKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          target?.isContentEditable
        ) {
          return;
        }
        e.preventDefault();
        setShowSearch(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user]);

  const logAudit = useCallback(
    (input: Omit<AuditLogInput, 'actorRole'>) => {
      if (!user) return;
      createAuditLog(user.uid, { ...input, actorRole: activeRole })
        .then((entry) => {
          setAuditLogs((prev) => [entry, ...prev].slice(0, 200));
        })
        .catch(() => {
          // Never block primary counter/ledger actions if an audit append fails
        });
    },
    [user, activeRole]
  );

  const applyRoleSwitch = (nextRole: StaffRole) => {
    setActiveRole(nextRole);
    try {
      localStorage.setItem(ROLE_KEY, nextRole);
    } catch {
      // Ignore storage restrictions
    }
    const allowed = ROLE_ALLOWED_SHEETS[nextRole];
    if (!allowed.includes(activeSheet)) {
      setActiveSheet(allowed[0]);
    }
    notify(`Switched workspace view to ${nextRole}.`);
  };

  const handleChangeRole = (nextRole: StaffRole) => {
    const needsPin =
      Boolean(prefs.rolePinHash) &&
      (nextRole === 'Owner' || nextRole === 'Manager') &&
      (activeRole === 'Cashier' || activeRole === 'Stock Keeper');
    if (needsPin) {
      setPendingRoleUnlock(nextRole);
      return;
    }
    applyRoleSwitch(nextRole);
  };

  const metrics = useMemo(
    () => computeMetrics(products, sales, purchases, expenses, customers, suppliers),
    [products, sales, purchases, expenses, customers, suppliers]
  );

  const uniqueInvoiceCount = useMemo(
    () => new Set(sales.map((s) => s.invoiceNo)).size,
    [sales]
  );

  const newOrderCount = useMemo(
    () => onlineOrders.filter((o) => o.status === 'New').length,
    [onlineOrders]
  );

  const restockDueCount = useMemo(() => {
    const groups = groupLowStockBySupplier(
      products,
      suppliers,
      restockSettings.includeOutOfStockOnly
    );
    const today = todayIso();
    return groups.filter((g) =>
      isSupplierReminderDue(g.supplierName, restockSettings, restockLogs, today)
    ).length;
  }, [products, suppliers, restockSettings, restockLogs]);

  const overdueSmsDueCount = useMemo(() => {
    const items = computeOverdueCustomers(customers, sales, smsLogs, smsSettings, todayIso());
    return items.filter((it) => it.isEligibleNow).length;
  }, [customers, sales, smsLogs, smsSettings]);

  // One-time-per-session toast when eligible overdue khata SMS reminders exist
  useEffect(() => {
    if (!authReady || !user || loadingData) return;
    if (!smsSettings.enabled || !smsSettings.autoPromptOnOpen) return;
    if (overdueSmsDueCount <= 0) return;
    if (smsPromptedRef.current === user.uid) return;
    smsPromptedRef.current = user.uid;
    notify(`${overdueSmsDueCount} ग्राहकलाई उधारो SMS रिमाइन्डर पठाउन तयार छ।`);
  }, [authReady, user, loadingData, smsSettings.enabled, smsSettings.autoPromptOnOpen, overdueSmsDueCount, notify]);

  const todayDate = todayIso();
  const chequesDueCount = useMemo(
    () => cheques.filter((c) => c.status === 'Pending' || c.status === 'Deposited').length,
    [cheques]
  );
  const openDepositsCount = useMemo(
    () => deposits.filter((d) => d.status === 'Open' || d.status === 'Partially Applied').length,
    [deposits]
  );
  const unbilledChallansCount = useMemo(
    () => challans.filter((c) => c.status === 'Delivered').length,
    [challans]
  );
  const dueRecurringCount = useMemo(
    () => recurring.filter((r) => r.active && r.nextRunDate <= todayDate).length,
    [recurring, todayDate]
  );

  const opsAlerts = useMemo<OpsAlertItem[]>(() => {
    const items: OpsAlertItem[] = [];
    if (metrics.outOfStockCount > 0) {
      items.push({
        id: `oos:${metrics.outOfStockCount}`,
        sheet: 'inventory',
        title: `${metrics.outOfStockCount} out-of-stock SKU${metrics.outOfStockCount === 1 ? '' : 's'}`,
        detail: 'Restock or adjust inventory counts before counter billing.',
        tone: 'red',
        icon: 'stock',
      });
    }
    if (metrics.lowStockCount > 0) {
      items.push({
        id: `low:${metrics.lowStockCount}`,
        sheet: 'inventory',
        title: `${metrics.lowStockCount} low-stock SKU${metrics.lowStockCount === 1 ? '' : 's'}`,
        detail: 'At or below reorder level.',
        tone: 'amber',
        icon: 'stock',
      });
    }
    const threeDaysAhead = new Date();
    threeDaysAhead.setDate(threeDaysAhead.getDate() + 3);
    const soonIso = threeDaysAhead.toISOString().slice(0, 10);
    const urgentCheques = cheques.filter(
      (c) =>
        (c.status === 'Pending' || c.status === 'Deposited') &&
        Boolean(c.chequeDate) &&
        c.chequeDate <= soonIso
    );
    if (urgentCheques.length > 0) {
      const overdueCount = urgentCheques.filter((c) => c.chequeDate < todayDate).length;
      items.push({
        id: `cheques:${urgentCheques.length}:${overdueCount}`,
        sheet: 'cheques',
        title: `${urgentCheques.length} cheque${urgentCheques.length === 1 ? '' : 's'} due soon${overdueCount > 0 ? ` (${overdueCount} overdue)` : ''}`,
        detail: 'Pending or deposited PDCs due within 3 days.',
        tone: overdueCount > 0 ? 'red' : 'amber',
        icon: 'cheque',
      });
    }
    if (dueRecurringCount > 0) {
      items.push({
        id: `recurring:${dueRecurringCount}:${todayDate}`,
        sheet: 'recurring',
        title: `${dueRecurringCount} recurring bill${dueRecurringCount === 1 ? '' : 's'} due`,
        detail: 'Ready to generate invoices today.',
        tone: 'blue',
        icon: 'recurring',
      });
    }
    if (unbilledChallansCount > 0) {
      items.push({
        id: `challans:${unbilledChallansCount}`,
        sheet: 'challans',
        title: `${unbilledChallansCount} delivered challan${unbilledChallansCount === 1 ? '' : 's'} unbilled`,
        detail: 'Convert delivered challans into sales invoices.',
        tone: 'blue',
        icon: 'challan',
      });
    }
    const dueCustomers = customers.filter((c) => c.balanceDue > 0);
    if (dueCustomers.length > 0) {
      const totalDue = dueCustomers.reduce((acc, c) => acc + c.balanceDue, 0);
      items.push({
        id: `dues:${dueCustomers.length}:${Math.round(totalDue)}`,
        sheet: 'customers',
        title: `${dueCustomers.length} customer${dueCustomers.length === 1 ? '' : 's'} with open dues`,
        detail: `Total receivable: ${formatMoney(totalDue, 'NPR')}`,
        tone: 'amber',
        icon: 'dues',
      });
    }
    return items;
  }, [
    metrics.outOfStockCount,
    metrics.lowStockCount,
    cheques,
    todayDate,
    dueRecurringCount,
    unbilledChallansCount,
    customers,
  ]);

  const sheetCounts: Partial<Record<SheetId, number>> = useMemo(
    () => ({
      inventory: products.length,
      sales: uniqueInvoiceCount,
      estimates: estimates.length,
      challans: unbilledChallansCount,
      recurring: dueRecurringCount,
      'online-orders': newOrderCount,
      purchases: purchases.length,
      expenses: expenses.length,
      customers: customers.length,
      suppliers: suppliers.length,
      payments: payments.length,
      cheques: chequesDueCount,
      deposits: openDepositsCount,
      accounts: accounts.length,
      journals: journals.length,
      staff: staff.length,
    }),
    [
      products.length,
      uniqueInvoiceCount,
      estimates.length,
      unbilledChallansCount,
      dueRecurringCount,
      newOrderCount,
      purchases.length,
      expenses.length,
      customers.length,
      suppliers.length,
      payments.length,
      chequesDueCount,
      openDepositsCount,
      accounts.length,
      journals.length,
      staff.length,
    ]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-xs text-slate-500">
        कार्यक्षेत्र लोड हुँदैछ...
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  const uid = user.uid;
  const currency: CurrencyCode = 'NPR';
  const shopName = profile?.shopName ?? 'My Retail Shop';
  const nextInvoiceNo = `INV-${1001 + uniqueInvoiceCount}`;

  const handleSeedSample = async () => {
    setSeeding(true);
    try {
      await seedSampleRetailData(uid);
      await loadWorkbook(user);
      notify('Sample retail data loaded.');
    } finally {
      setSeeding(false);
    }
  };

  const handleExportWorkbook = () => {
    exportFullWorkbook({
      shopName,
      currency: 'NRS',
      products,
      sales,
      purchases,
      expenses,
      customers,
      suppliers,
    });
    notify('Exported full .xlsx workbook with live Excel formulas.');
  };

  const handleAddProduct = async (input: ProductInput) => {
    const created = await createProduct(uid, input);
    setProducts((prev) => [...prev, created].sort((a, b) => a.sku.localeCompare(b.sku)));
    notify(`Added SKU ${created.sku}.`);
  };

  const handleUpdateProduct = async (id: string, patch: Partial<ProductInput>) => {
    await updateProduct(uid, id, patch);
    setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const handleDeleteProduct = async (product: Product) => {
    await deleteProduct(uid, product.id);
    setProducts((prev) => prev.filter((p) => p.id !== product.id));
    notify(`Deleted SKU ${product.sku}.`);
  };

  const handleCreateMultiSale = async (
    header: MultiSaleHeaderInput,
    lines: MultiSaleLineInput[],
    opts: {
      linkedCustomer?: Customer;
      linkedAccount?: Account;
      accountDeposits?: { account: Account; amount: number }[];
      splitLegs?: SplitPaymentLeg[];
    }
  ): Promise<Sale[]> => {
    const applyOptimisticLocal = (queueId: string): Sale[] => {
      const stockDeltas: Record<string, number> = {};
      let grandTotal = 0;
      const optimisticSales: Sale[] = lines.map((line, idx) => {
        const subtotal = line.qty * line.unitPrice - line.discount;
        const totalAmount = Math.max(0, Math.round((subtotal + line.taxAmount) * 100) / 100);
        const grossProfit = Math.round((subtotal - line.qty * line.unitCost) * 100) / 100;
        grandTotal += totalAmount;
        if (line.productId && header.status !== 'Voided') {
          stockDeltas[line.productId] = (stockDeltas[line.productId] ?? 0) + line.qty;
        }
        return {
          id: `off_${queueId}_${idx}`,
          ownerId: uid,
          invoiceNo: header.invoiceNo,
          date: header.date,
          customerName: header.customerName,
          productId: line.productId,
          sku: line.sku,
          productName: line.productName,
          qty: line.qty,
          unitPrice: line.unitPrice,
          unitCost: line.unitCost,
          discount: line.discount,
          taxAmount: line.taxAmount,
          totalAmount,
          grossProfit,
          paymentMethod: header.paymentMethod,
          status: header.status,
        };
      });

      setSales((prev) => [...optimisticSales, ...prev]);
      if (Object.keys(stockDeltas).length > 0) {
        setProducts((prev) =>
          prev.map((p) =>
            stockDeltas[p.id]
              ? { ...p, stockQty: Math.max(0, Math.round((p.stockQty - stockDeltas[p.id]) * 100) / 100) }
              : p
          )
        );
      }
      const paid = header.paidAmount ?? (header.status === 'Paid' ? grandTotal : 0);
      const dueAdded = header.status === 'Voided' ? 0 : Math.max(0, Math.round((grandTotal - paid) * 100) / 100);
      if (opts.linkedCustomer && dueAdded > 0) {
        setCustomers((prev) =>
          prev.map((c) =>
            c.id === opts.linkedCustomer!.id
              ? { ...c, balanceDue: Math.round((c.balanceDue + dueAdded) * 100) / 100 }
              : c
          )
        );
      }
      if (opts.accountDeposits && opts.accountDeposits.length > 0) {
        const depositMap: Record<string, number> = {};
        for (const dep of opts.accountDeposits) {
          depositMap[dep.account.id] = (depositMap[dep.account.id] ?? 0) + dep.amount;
        }
        setAccounts((prev) =>
          prev.map((a) =>
            depositMap[a.id] ? { ...a, balance: Math.round((a.balance + depositMap[a.id]) * 100) / 100 } : a
          )
        );
      } else if (opts.linkedAccount && paid > 0) {
        setAccounts((prev) =>
          prev.map((a) =>
            a.id === opts.linkedAccount!.id
              ? { ...a, balance: Math.round((a.balance + paid) * 100) / 100 }
              : a
          )
        );
      }
      return optimisticSales;
    };

    const queueLocally = (): Sale[] => {
      const qId = makeSafeId('q');
      const queued: OfflineQueuedSale = {
        id: qId,
        createdAt: new Date().toISOString(),
        header,
        lines,
        linkedCustomerId: opts.linkedCustomer?.id,
        linkedCustomerName: opts.linkedCustomer?.name,
        linkedAccountId: opts.linkedAccount?.id,
        accountDeposits: opts.accountDeposits?.map((d) => ({
          accountId: d.account.id,
          amount: d.amount,
        })),
        splitLegs: opts.splitLegs,
      };
      const nextQueue = enqueueOfflineSale(uid, queued);
      setOfflineQueue(nextQueue);
      const localSales = applyOptimisticLocal(qId);
      notify(`अफलाइन बिल ${header.invoiceNo} सेभ भयो — इन्टरनेट आएपछि अटो-सिंक हुनेछ।`);
      return localSales;
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return queueLocally();
    }

    const productsById = new Map(products.map((p) => [p.id, p]));
    try {
      const res = await createMultiItemSale(uid, header, lines, {
        productsById,
        linkedCustomer: opts.linkedCustomer,
        linkedAccount: opts.linkedAccount,
        accountDeposits: opts.accountDeposits,
      });
      setSales((prev) => [...res.sales, ...prev]);
      if (Object.keys(res.stockDeltas).length > 0) {
        setProducts((prev) =>
          prev.map((p) =>
            res.stockDeltas[p.id]
              ? { ...p, stockQty: Math.max(0, Math.round((p.stockQty - res.stockDeltas[p.id]) * 100) / 100) }
              : p
          )
        );
      }
      if (opts.linkedCustomer && res.customerNextBalance !== undefined) {
        setCustomers((prev) =>
          prev.map((c) => (c.id === opts.linkedCustomer!.id ? { ...c, balanceDue: res.customerNextBalance! } : c))
        );
      }
      if (res.accountNextBalances && Object.keys(res.accountNextBalances).length > 0) {
        setAccounts((prev) =>
          prev.map((a) =>
            res.accountNextBalances![a.id] !== undefined
              ? { ...a, balance: res.accountNextBalances![a.id] }
              : a
          )
        );
      } else if (opts.linkedAccount && res.accountNextBalance !== undefined) {
        setAccounts((prev) =>
          prev.map((a) => (a.id === opts.linkedAccount!.id ? { ...a, balance: res.accountNextBalance! } : a))
        );
      }
      notify(`बिल ${header.invoiceNo} सेभ भयो (${res.sales.length} सामान)।`);
      return res.sales;
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        return queueLocally();
      }
      throw err;
    }
  };

  const handleQuickAddCustomer = async (input: {
    name: string;
    phone: string;
    balanceDue?: number;
    creditLimit?: number;
  }): Promise<Customer> => {
    const cleanInput = {
      name: input.name.trim(),
      phone: input.phone.trim(),
      email: '',
      balanceDue: Math.max(0, Number(input.balanceDue) || 0),
      creditLimit: input.creditLimit && input.creditLimit > 0 ? Math.max(0, Number(input.creditLimit)) : undefined,
      notes: '',
    };
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const localCustomer: Customer = {
        id: makeSafeId('cus_off'),
        ownerId: uid,
        ...cleanInput,
      };
      setCustomers((prev) => [...prev, localCustomer].sort((a, b) => a.name.localeCompare(b.name)));
      notify(`अफलाइन ग्राहक "${localCustomer.name}" थपियो।`);
      return localCustomer;
    }
    const created = await createCustomer(uid, cleanInput);
    setCustomers((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
    notify(`नयाँ ग्राहक "${created.name}" थपियो।`);
    return created;
  };

  const handleUpdateSaleStatus = async (sale: Sale, status: SaleStatus, paymentMethod: PaymentMethod) => {
    const linked = products.find((p) => p.id === sale.productId);
    await updateSaleStatus(uid, sale, status, paymentMethod, linked?.stockQty);
    setSales((prev) => prev.map((s) => (s.id === sale.id ? { ...s, status, paymentMethod } : s)));
    if (status === 'Voided' && sale.status !== 'Voided') {
      if (linked) {
        setProducts((prev) => prev.map((p) => (p.id === linked.id ? { ...p, stockQty: linked.stockQty + sale.qty } : p)));
      }
      logAudit({
        action: 'VOID_SALE',
        entityType: 'Sale',
        refNo: sale.invoiceNo,
        summary: `Voided ${sale.productName} (qty ${sale.qty}) for ${sale.customerName}`,
        amount: sale.totalAmount,
        date: todayIso(),
      });
    }
    notify(`Updated ${sale.invoiceNo} → ${status}.`);
  };

  const handleDeleteSale = async (sale: Sale) => {
    await deleteSale(uid, sale.id);
    setSales((prev) => prev.filter((s) => s.id !== sale.id));
    logAudit({
      action: 'DELETE_RECORD',
      entityType: 'Sale',
      refNo: sale.invoiceNo,
      summary: `Deleted sale line ${sale.productName} (${sale.customerName})`,
      amount: sale.totalAmount,
      date: todayIso(),
    });
    notify(`Deleted line from ${sale.invoiceNo}.`);
  };

  const handleCreateSalesReturn = async (
    input: SalesReturnInput,
    opts: { linkedCustomer?: Customer; linkedAccount?: Account }
  ) => {
    const productsById = new Map(products.map((p) => [p.id, p]));
    const res = await createSalesReturn(uid, input, {
      productsById,
      linkedCustomer: opts.linkedCustomer,
      linkedAccount: opts.linkedAccount,
    });
    setSalesReturns((prev) => [res.salesReturn, ...prev]);
    if (Object.keys(res.stockRestored).length > 0) {
      setProducts((prev) =>
        prev.map((p) =>
          res.stockRestored[p.id]
            ? { ...p, stockQty: Math.round((p.stockQty + res.stockRestored[p.id]) * 100) / 100 }
            : p
        )
      );
    }
    if (opts.linkedCustomer && res.customerNextBalance !== undefined) {
      setCustomers((prev) =>
        prev.map((c) => (c.id === opts.linkedCustomer!.id ? { ...c, balanceDue: res.customerNextBalance! } : c))
      );
    }
    if (opts.linkedAccount && res.accountNextBalance !== undefined) {
      setAccounts((prev) =>
        prev.map((a) => (a.id === opts.linkedAccount!.id ? { ...a, balance: res.accountNextBalance! } : a))
      );
    }
    notify(`Issued credit note ${res.salesReturn.creditNoteNo} & restored stock.`);
  };

  const handleDeleteSalesReturn = async (ret: SalesReturn) => {
    await deleteSalesReturn(uid, ret.id);
    setSalesReturns((prev) => prev.filter((r) => r.id !== ret.id));
    notify(`Deleted credit note ${ret.creditNoteNo}.`);
  };

  const handleCreatePurchaseReturn = async (
    input: PurchaseReturnInput,
    opts: { linkedSupplier?: Supplier; linkedAccount?: Account }
  ) => {
    const productsById = new Map(products.map((p) => [p.id, p]));
    const res = await createPurchaseReturn(uid, input, {
      productsById,
      linkedSupplier: opts.linkedSupplier,
      linkedAccount: opts.linkedAccount,
    });
    setPurchaseReturns((prev) => [res.purchaseReturn, ...prev]);
    if (Object.keys(res.stockDeducted).length > 0) {
      setProducts((prev) =>
        prev.map((p) =>
          res.stockDeducted[p.id]
            ? { ...p, stockQty: Math.max(0, Math.round((p.stockQty - res.stockDeducted[p.id]) * 100) / 100) }
            : p
        )
      );
    }
    if (opts.linkedSupplier && res.supplierNextBalance !== undefined) {
      setSuppliers((prev) =>
        prev.map((s) => (s.id === opts.linkedSupplier!.id ? { ...s, balanceOwed: res.supplierNextBalance! } : s))
      );
    }
    if (opts.linkedAccount && res.accountNextBalance !== undefined) {
      setAccounts((prev) =>
        prev.map((a) => (a.id === opts.linkedAccount!.id ? { ...a, balance: res.accountNextBalance! } : a))
      );
    }
    notify(`Issued debit note ${res.purchaseReturn.debitNoteNo} & deducted stock.`);
  };

  const handleDeletePurchaseReturn = async (ret: PurchaseReturn) => {
    await deletePurchaseReturn(uid, ret.id);
    setPurchaseReturns((prev) => prev.filter((r) => r.id !== ret.id));
    notify(`Deleted debit note ${ret.debitNoteNo}.`);
  };

  const handleCreateCheque = async (input: ChequeInput) => {
    const created = await createCheque(uid, input);
    setCheques((prev) => [created, ...prev]);
    notify(`Logged ${created.direction.toLowerCase()} cheque ${created.chequeNo}.`);
  };

  const handleUpdateChequeStatus = async (
    cheque: Cheque,
    nextStatus: ChequeStatus,
    opts?: {
      clearedDate?: string;
      notes?: string;
      linkedAccount?: Account;
      linkedCustomer?: Customer;
      linkedSupplier?: Supplier;
      postBalances?: boolean;
    }
  ) => {
    const res = await updateChequeStatus(uid, cheque, nextStatus, opts);
    setCheques((prev) =>
      prev.map((c) =>
        c.id === cheque.id
          ? {
              ...c,
              status: nextStatus,
              clearedDate: res.clearedDate,
              notes: opts?.notes ?? c.notes,
              accountId: opts?.linkedAccount?.id ?? c.accountId,
              accountName: opts?.linkedAccount?.name ?? c.accountName,
            }
          : c
      )
    );
    if (opts?.linkedAccount && res.accountNextBalance !== undefined) {
      setAccounts((prev) =>
        prev.map((a) => (a.id === opts.linkedAccount!.id ? { ...a, balance: res.accountNextBalance! } : a))
      );
    }
    if (opts?.linkedCustomer && res.customerNextBalance !== undefined) {
      setCustomers((prev) =>
        prev.map((c) => (c.id === opts.linkedCustomer!.id ? { ...c, balanceDue: res.customerNextBalance! } : c))
      );
    }
    if (opts?.linkedSupplier && res.supplierNextBalance !== undefined) {
      setSuppliers((prev) =>
        prev.map((s) => (s.id === opts.linkedSupplier!.id ? { ...s, balanceOwed: res.supplierNextBalance! } : s))
      );
    }
    notify(`Cheque ${cheque.chequeNo} marked ${nextStatus}.`);
  };

  const handleDeleteCheque = async (cheque: Cheque) => {
    await deleteCheque(uid, cheque.id);
    setCheques((prev) => prev.filter((c) => c.id !== cheque.id));
    notify(`Deleted cheque ${cheque.chequeNo}.`);
  };

  const handleCreateDeposit = async (input: CustomerDepositInput, linkedAccount?: Account) => {
    const res = await createCustomerDeposit(uid, input, linkedAccount);
    setDeposits((prev) => [res.deposit, ...prev]);
    if (linkedAccount && res.accountNextBalance !== undefined) {
      setAccounts((prev) =>
        prev.map((a) => (a.id === linkedAccount.id ? { ...a, balance: res.accountNextBalance! } : a))
      );
    }
    notify(`Recorded ${res.deposit.kind.toLowerCase()} ${res.deposit.refNo}.`);
  };

  const handleApplyDeposit = async (
    deposit: CustomerDeposit,
    applyAmount: number,
    linkedCustomer?: Customer,
    notes?: string
  ) => {
    const res = await applyCustomerDeposit(uid, deposit, applyAmount, linkedCustomer, notes);
    setDeposits((prev) =>
      prev.map((d) =>
        d.id === deposit.id
          ? {
              ...d,
              appliedAmount: res.appliedAmount,
              status: res.status,
              notes: notes ?? d.notes,
            }
          : d
      )
    );
    if (linkedCustomer && res.customerNextBalance !== undefined) {
      setCustomers((prev) =>
        prev.map((c) => (c.id === linkedCustomer.id ? { ...c, balanceDue: res.customerNextBalance! } : c))
      );
    }
    notify(`Applied deposit ${deposit.refNo} (${res.status}).`);
  };

  const handleRefundDeposit = async (
    deposit: CustomerDeposit,
    linkedAccount?: Account,
    notes?: string
  ) => {
    const res = await refundCustomerDeposit(uid, deposit, linkedAccount, notes);
    setDeposits((prev) =>
      prev.map((d) => (d.id === deposit.id ? { ...d, status: 'Refunded', notes: notes ?? d.notes } : d))
    );
    if (linkedAccount && res.accountNextBalance !== undefined) {
      setAccounts((prev) =>
        prev.map((a) => (a.id === linkedAccount.id ? { ...a, balance: res.accountNextBalance! } : a))
      );
    }
    notify(`Refunded deposit ${deposit.refNo}.`);
  };

  const handleDeleteDeposit = async (deposit: CustomerDeposit) => {
    await deleteCustomerDeposit(uid, deposit.id);
    setDeposits((prev) => prev.filter((d) => d.id !== deposit.id));
    notify(`Deleted deposit ${deposit.refNo}.`);
  };

  const handleSavePayment = async (
    input: PaymentInput,
    opts?: { partyCurrentBalance?: number; linkedAccount?: Account }
  ) => {
    const res = await createPayment(uid, input, opts);
    setPayments((prev) => [res.payment, ...prev]);
    if (res.partyNextBalance !== undefined) {
      if (input.partyType === 'customer') {
        setCustomers((prev) =>
          prev.map((c) => (c.id === input.partyId ? { ...c, balanceDue: res.partyNextBalance! } : c))
        );
      } else {
        setSuppliers((prev) =>
          prev.map((s) => (s.id === input.partyId ? { ...s, balanceOwed: res.partyNextBalance! } : s))
        );
      }
    }
    if (opts?.linkedAccount && res.accountNextBalance !== undefined) {
      setAccounts((prev) =>
        prev.map((a) => (a.id === opts.linkedAccount!.id ? { ...a, balance: res.accountNextBalance! } : a))
      );
    }
    notify(`Recorded ${input.type === 'in' ? 'Payment In' : 'Payment Out'} ${res.payment.refNo}.`);
  };

  const handleConvertEstimateToSale = async (est: Estimate) => {
    const gross = est.items.reduce((a, it) => a + Math.max(0, it.qty * it.unitPrice - it.discount), 0);
    const lines: MultiSaleLineInput[] = est.items.map((it) => {
      const net = Math.max(0, it.qty * it.unitPrice - it.discount);
      const share = gross > 0 ? net / gross : 1 / est.items.length;
      return {
        productId: it.productId,
        sku: it.sku,
        productName: it.productName,
        qty: it.qty,
        unitPrice: it.unitPrice,
        unitCost: it.unitCost,
        discount: Number((it.discount + est.discount * share).toFixed(2)),
        taxAmount: Number((est.taxAmount * share).toFixed(2)),
      };
    });
    const linkedCustomer = customers.find((c) => c.name === est.customerName);
    await handleCreateMultiSale(
      {
        invoiceNo: nextInvoiceNo,
        date: todayIso(),
        customerName: est.customerName,
        paymentMethod: 'Credit',
        status: 'Pending',
        paidAmount: 0,
      },
      lines,
      { linkedCustomer }
    );
    await updateEstimateStatus(uid, est.id, { status: 'Converted' });
    setEstimates((prev) => prev.map((e) => (e.id === est.id ? { ...e, status: 'Converted' } : e)));
    setActiveSheet('sales');
    notify(`Converted ${est.estimateNo} to invoice ${nextInvoiceNo}.`);
  };

  const handleConvertChallanToSale = async (chl: DeliveryChallan) => {
    const gross = chl.items.reduce((a, it) => a + Math.max(0, it.qty * it.unitPrice - it.discount), 0);
    const lines: MultiSaleLineInput[] = chl.items.map((it) => {
      const net = Math.max(0, it.qty * it.unitPrice - it.discount);
      const share = gross > 0 ? net / gross : 1 / chl.items.length;
      return {
        productId: it.productId,
        sku: it.sku,
        productName: it.productName,
        qty: it.qty,
        unitPrice: it.unitPrice,
        unitCost: it.unitCost,
        discount: Number((it.discount + chl.discount * share).toFixed(2)),
        taxAmount: Number((chl.taxAmount * share).toFixed(2)),
      };
    });
    const linkedCustomer =
      customers.find((c) => c.id === chl.customerId) ??
      customers.find((c) => c.name === chl.customerName);
    const invoiceNo = nextInvoiceNo;
    await handleCreateMultiSale(
      {
        invoiceNo,
        date: todayIso(),
        customerName: chl.customerName,
        paymentMethod: 'Credit',
        status: 'Pending',
        paidAmount: 0,
      },
      lines,
      { linkedCustomer }
    );
    await updateChallanStatus(uid, chl.id, { status: 'Invoiced', invoicedNo: invoiceNo });
    setChallans((prev) =>
      prev.map((c) => (c.id === chl.id ? { ...c, status: 'Invoiced', invoicedNo: invoiceNo } : c))
    );
    setActiveSheet('sales');
    notify(`Converted challan ${chl.challanNo} to invoice ${invoiceNo}.`);
  };

  const handleGenerateRecurringSale = async (tpl: RecurringInvoice, nextRunDate: string) => {
    const gross = tpl.items.reduce((a, it) => a + Math.max(0, it.qty * it.unitPrice - it.discount), 0);
    const lines: MultiSaleLineInput[] = tpl.items.map((it) => {
      const net = Math.max(0, it.qty * it.unitPrice - it.discount);
      const share = gross > 0 ? net / gross : 1 / tpl.items.length;
      return {
        productId: it.productId,
        sku: it.sku,
        productName: it.productName,
        qty: it.qty,
        unitPrice: it.unitPrice,
        unitCost: it.unitCost,
        discount: Number((it.discount + tpl.discount * share).toFixed(2)),
        taxAmount: Number((tpl.taxAmount * share).toFixed(2)),
      };
    });
    const linkedCustomer =
      customers.find((c) => c.id === tpl.customerId) ??
      customers.find((c) => c.name === tpl.customerName);
    const runDate = todayIso();
    const invoiceNo = nextInvoiceNo;
    await handleCreateMultiSale(
      {
        invoiceNo,
        date: runDate,
        customerName: tpl.customerName,
        paymentMethod: 'Credit',
        status: 'Pending',
        paidAmount: 0,
      },
      lines,
      { linkedCustomer }
    );
    await updateRecurringInvoice(uid, tpl.id, { lastRunDate: runDate, nextRunDate });
    setRecurring((prev) =>
      prev
        .map((r) => (r.id === tpl.id ? { ...r, lastRunDate: runDate, nextRunDate } : r))
        .sort((a, b) => a.nextRunDate.localeCompare(b.nextRunDate) || a.templateName.localeCompare(b.templateName))
    );
    notify(`Generated invoice ${invoiceNo} from "${tpl.templateName}".`);
  };

  const handleAddPurchase = async (input: PurchaseInput, currentStock?: number) => {
    const created = await createPurchase(uid, input, currentStock);
    setPurchases((prev) => [created, ...prev]);
    if (created.status === 'Received' && created.productId && currentStock !== undefined) {
      setProducts((prev) =>
        prev.map((p) =>
          p.id === created.productId
            ? { ...p, stockQty: Math.round((currentStock + created.qty) * 100) / 100, costPrice: created.unitCost }
            : p
        )
      );
    }
    notify(`Saved purchase order ${created.poNo}.`);
  };

  const handleUpdatePurchaseStatus = async (
    purchase: Purchase,
    status: PurchaseStatus,
    paymentStatus: PaymentStatus
  ) => {
    const linked = products.find((p) => p.id === purchase.productId);
    await updatePurchaseStatus(uid, purchase, status, paymentStatus, linked?.stockQty);
    setPurchases((prev) => prev.map((p) => (p.id === purchase.id ? { ...p, status, paymentStatus } : p)));
    if (status === 'Received' && purchase.status !== 'Received' && linked) {
      setProducts((prev) =>
        prev.map((p) =>
          p.id === linked.id
            ? { ...p, stockQty: linked.stockQty + purchase.qty, costPrice: purchase.unitCost }
            : p
        )
      );
      notify(`Received ${purchase.poNo} — added ${purchase.qty} units to stock.`);
    } else {
      notify(`Updated ${purchase.poNo}.`);
    }
  };

  const handleDeletePurchase = async (purchase: Purchase) => {
    await deletePurchase(uid, purchase.id);
    setPurchases((prev) => prev.filter((p) => p.id !== purchase.id));
    notify(`Deleted ${purchase.poNo}.`);
  };

  const handleSaveScratchCell = async (
    cellKey: string,
    row: number,
    col: number,
    raw: string,
    existsAlready: boolean
  ) => {
    await saveScratchCell(uid, cellKey, row, col, raw, existsAlready);
    setScratchCells((prev) => {
      const rest = prev.filter((c) => c.id.toUpperCase() !== cellKey.toUpperCase());
      if (!raw.trim()) return rest;
      return [...rest, { id: cellKey.toUpperCase(), ownerId: uid, row, col, raw }];
    });
  };

  const ledgerCustomer =
    ledgerModal?.partyType === 'customer'
      ? customers.find((c) => c.id === ledgerModal.partyId)
      : undefined;
  const ledgerSupplier =
    ledgerModal?.partyType === 'supplier'
      ? suppliers.find((s) => s.id === ledgerModal.partyId)
      : undefined;

  return (
    <WorkbookShell
      shopName={shopName}
      userEmail={user.email}
      activeRole={activeRole}
      activeSheet={activeSheet}
      onSelectSheet={setActiveSheet}
      onOpenImport={() => setShowImport(true)}
      onExportWorkbook={handleExportWorkbook}
      onOpenSettings={() => setShowSettings(true)}
      onOpenSearch={() => setShowSearch(true)}
      opsAlerts={opsAlerts}
      onQuickSale={() => setShowNewSale(true)}
      onQuickPaymentIn={() => setPaymentModal({ type: 'in' })}
      onSignOut={() => signOutUser()}
      activeCell={activeCell}
      sheetCounts={sheetCounts}
      lowStockCount={metrics.lowStockCount + metrics.outOfStockCount}
      outOfStockCount={metrics.outOfStockCount}
      isSuperAdmin={isSuperAdmin}
      subscriptionBanner={
        !isSuperAdmin && ownTenant ? (() => {
          const daysLeft = daysUntilIso(ownTenant.expiresAt);
          if (ownTenant.status === 'Suspended') {
            return (
              <div className="no-print px-4 py-2 bg-red-600 text-white text-xs font-medium flex items-center justify-between gap-2">
                <span>
                  This shop subscription is currently suspended. Contact the platform administrator to reactivate.
                </span>
                <span className="font-mono text-[11px] opacity-90">{ownTenant.plan}</span>
              </div>
            );
          }
          if (ownTenant.status === 'Expired' || daysLeft < 0) {
            return (
              <div className="no-print px-4 py-2 bg-red-50 border-b border-red-200 text-red-800 text-xs font-medium flex items-center justify-between gap-2">
                <span>
                  Your {ownTenant.plan} subscription expired on {ownTenant.expiresAt}. Renew to keep full access.
                </span>
                <span className="font-mono text-[11px] font-semibold">EXPIRED</span>
              </div>
            );
          }
          if (daysLeft <= 3) {
            return (
              <div className="no-print px-4 py-2 bg-amber-50 border-b border-amber-200 text-amber-900 text-xs font-medium flex items-center justify-between gap-2">
                <span>
                  Your {ownTenant.plan} plan ends in {daysLeft} day{daysLeft === 1 ? '' : 's'} ({ownTenant.expiresAt}).
                </span>
                <span className="font-mono text-[11px] font-semibold">{ownTenant.status.toUpperCase()}</span>
              </div>
            );
          }
          return undefined;
        })() : undefined
      }
      offlinePendingCount={offlineQueue.length}
      offlineSyncing={offlineSyncing}
      onSyncOfflineQueue={syncOfflineQueue}
    >
      {loadingData ? (
        <div className="flex-1 flex items-center justify-center bg-slate-50 text-xs text-slate-500">
          डेटा सिंक हुँदैछ...
        </div>
      ) : activeSheet === 'saas-admin' && isSuperAdmin ? (
        <SaasAdminPanel
          currentUserUid={uid}
          currentUserEmail={user.email}
          onNotify={notify}
          onOwnTenantChanged={setOwnTenant}
        />
      ) : activeSheet === 'dashboard' ? (
        <DashboardView
          shopName={shopName}
          ownerWhatsapp={prefs.ownerWhatsapp}
          currency={currency}
          products={products}
          sales={sales}
          purchases={purchases}
          expenses={expenses}
          customers={customers}
          suppliers={suppliers}
          auditLogs={auditLogs}
          sampleSeeded={profile?.sampleSeeded ?? false}
          seeding={seeding}
          restockDueCount={restockDueCount}
          overdueSmsDueCount={overdueSmsDueCount}
          chequesDueCount={chequesDueCount}
          openDepositsCount={openDepositsCount}
          unbilledChallansCount={unbilledChallansCount}
          dueRecurringCount={dueRecurringCount}
          onOpenRestockReminders={() => setShowRestockReminders(true)}
          onOpenSmsReminders={() => setShowSmsReminders(true)}
          onOpenAuditLog={() => setShowAuditLog(true)}
          onSeedSample={handleSeedSample}
          onNavigate={setActiveSheet}
          onOpenNewSale={() => setShowNewSale(true)}
          onOpenImport={() => setShowImport(true)}
        />
      ) : activeSheet === 'daybook' ? (
        <DaybookSheet
          uid={uid}
          shopName={shopName}
          currency={currency}
          displayDateMode={prefs.dateMode}
          sales={sales}
          purchases={purchases}
          expenses={expenses}
          payments={payments}
          salesReturns={salesReturns}
          customers={customers}
          billTemplate={billTemplate}
          onNotify={notify}
        />
      ) : activeSheet === 'reports' ? (
        <ReportsView
          shopName={shopName}
          currency={currency}
          taxRate={profile?.taxRate ?? 13}
          billTemplate={billTemplate}
          products={products}
          sales={sales}
          purchases={purchases}
          expenses={expenses}
          salesReturns={salesReturns}
          purchaseReturns={purchaseReturns}
          customers={customers}
          suppliers={suppliers}
          accounts={accounts}
          payments={payments}
          deposits={deposits}
          journals={journals}
          payrollRuns={payrollRuns}
          staffAdvances={staffAdvances}
          tdsEntries={tdsEntries}
          taxPayments={taxPayments}
        />
      ) : activeSheet === 'ird-register' ? (
        <IrdRegisterSheet
          shopName={shopName}
          currency={currency}
          taxRate={profile?.taxRate ?? 13}
          billTemplate={billTemplate}
          sales={sales}
          purchases={purchases}
          salesReturns={salesReturns}
          purchaseReturns={purchaseReturns}
          customers={customers}
          suppliers={suppliers}
          tdsEntries={tdsEntries}
          taxPayments={taxPayments}
          onCreateTdsEntry={async (input: TdsEntryInput) => {
            const entry = await createTdsEntry(uid, input);
            setTdsEntries((prev) => [entry, ...prev]);
            notify(`Logged TDS ${entry.refNo}.`);
          }}
          onDeleteTdsEntry={async (id) => {
            const target = tdsEntries.find((e) => e.id === id);
            await deleteTdsEntry(uid, id);
            setTdsEntries((prev) => prev.filter((e) => e.id !== id));
            logAudit({
              action: 'DELETE_RECORD',
              entityType: 'TDS Entry',
              refNo: target?.refNo || id,
              summary: `Deleted TDS entry ${target?.refNo || ''}`.trim(),
              amount: target?.tdsAmount ?? 0,
              date: todayIso(),
            });
            notify('Deleted TDS entry.');
          }}
          onCreateTaxPayment={async (input: TaxPaymentInput) => {
            const p = await createTaxPayment(uid, input);
            setTaxPayments((prev) => [p, ...prev]);
            notify(`Recorded ${p.kind} payment ${p.voucherNo}.`);
          }}
          onDeleteTaxPayment={async (id) => {
            const target = taxPayments.find((p) => p.id === id);
            await deleteTaxPayment(uid, id);
            setTaxPayments((prev) => prev.filter((p) => p.id !== id));
            logAudit({
              action: 'DELETE_RECORD',
              entityType: 'Tax Payment',
              refNo: target?.voucherNo || id,
              summary: `Deleted ${target?.kind || 'tax'} payment log`,
              amount: target?.amount ?? 0,
              date: todayIso(),
            });
            notify('Deleted tax payment log.');
          }}
          onOpenBillDesigner={() => setActiveSheet('bill-designer')}
          onNotify={notify}
        />
      ) : activeSheet === 'pos' ? (
        <PosView
          uid={uid}
          currency={currency}
          shopName={shopName}
          defaultTaxRate={profile?.taxRate ?? 13}
          defaultPriceTier={prefs.defaultPriceTier}
          preventOutOfStock={prefs.preventOutOfStock}
          dateMode={prefs.dateMode}
          products={products}
          customers={customers}
          accounts={accounts}
          billTemplate={billTemplate}
          nextInvoiceNo={nextInvoiceNo}
          onCreateMultiSale={handleCreateMultiSale}
          onQuickAddCustomer={handleQuickAddCustomer}
          loyaltyEnabled={prefs.loyaltyEnabled ?? true}
          loyaltyEarnPerAmount={prefs.loyaltyEarnPerAmount ?? 100}
          loyaltyPointValue={prefs.loyaltyPointValue ?? 1}
          onUpdateCustomerLoyalty={async (customerId, nextPoints) => {
            await updateCustomer(uid, customerId, { loyaltyPoints: nextPoints });
            setCustomers((prev) =>
              prev.map((c) => (c.id === customerId ? { ...c, loyaltyPoints: nextPoints } : c))
            );
          }}
        />
      ) : activeSheet === 'inventory' ? (
        <InventorySheet
          shopName={shopName}
          currency={currency}
          dateMode={prefs.dateMode}
          products={products}
          suppliers={suppliers}
          stockAdjustments={stockAdjustments}
          onAddProduct={handleAddProduct}
          onUpdateProduct={handleUpdateProduct}
          onDeleteProduct={handleDeleteProduct}
          onCreateStockAdjustment={async (input: StockAdjustmentInput) => {
            const res = await createStockAdjustment(uid, input);
            setStockAdjustments((prev) => [res.adjustment, ...prev]);
            setProducts((prev) =>
              prev.map((p) => (p.id === input.product.id ? { ...p, stockQty: res.nextStock } : p))
            );
            logAudit({
              action: 'STOCK_ADJUST',
              entityType: 'Stock',
              refNo: res.adjustment.refNo,
              summary: `${res.adjustment.reason}: ${input.product.name} (${res.adjustment.direction === 'out' ? '-' : '+'}${res.adjustment.qty} ${res.adjustment.unit})`,
              amount: Math.abs(res.adjustment.qty * input.product.costPrice),
              date: res.adjustment.date || todayIso(),
            });
            notify(`Logged stock adjustment ${res.adjustment.refNo}.`);
          }}
          onDeleteStockAdjustment={async (id) => {
            const target = stockAdjustments.find((a) => a.id === id);
            await deleteStockAdjustment(uid, id);
            setStockAdjustments((prev) => prev.filter((a) => a.id !== id));
            logAudit({
              action: 'DELETE_RECORD',
              entityType: 'Stock Adjustment',
              refNo: target?.refNo || id,
              summary: `Deleted stock adjustment log ${target?.refNo || ''}`.trim(),
              amount: 0,
              date: todayIso(),
            });
            notify('Deleted stock adjustment log.');
          }}
          onActiveCellChange={setActiveCell}
        />
      ) : activeSheet === 'sales' ? (
        <SalesSheet
          currency={currency}
          shopName={shopName}
          dateMode={prefs.dateMode}
          sales={sales}
          salesReturns={salesReturns}
          products={products}
          customers={customers}
          accounts={accounts}
          billTemplate={billTemplate}
          onUpdateSaleStatus={handleUpdateSaleStatus}
          onDeleteSale={handleDeleteSale}
          onCreateSalesReturn={handleCreateSalesReturn}
          onDeleteSalesReturn={handleDeleteSalesReturn}
          onOpenNewSale={() => setShowNewSale(true)}
          onActiveCellChange={setActiveCell}
        />
      ) : activeSheet === 'estimates' ? (
        <EstimatesSheet
          currency={currency}
          shopName={shopName}
          defaultTaxRate={profile?.taxRate ?? 13}
          dateMode={prefs.dateMode}
          estimates={estimates}
          products={products}
          customers={customers}
          billTemplate={billTemplate}
          onCreateEstimate={async (input: EstimateInput) => {
            const c = await createEstimate(uid, input);
            setEstimates((prev) => [c, ...prev]);
            notify(`Saved estimate ${c.estimateNo}.`);
          }}
          onUpdateStatus={async (id, status) => {
            await updateEstimateStatus(uid, id, { status });
            setEstimates((prev) => prev.map((e) => (e.id === id ? { ...e, status } : e)));
            notify(`Marked estimate ${status}.`);
          }}
          onConvertToSale={handleConvertEstimateToSale}
          onDeleteEstimate={async (id) => {
            await deleteEstimate(uid, id);
            setEstimates((prev) => prev.filter((e) => e.id !== id));
            notify('Deleted estimate.');
          }}
        />
      ) : activeSheet === 'challans' ? (
        <ChallansSheet
          currency={currency}
          shopName={shopName}
          defaultTaxRate={profile?.taxRate ?? 13}
          dateMode={prefs.dateMode}
          challans={challans}
          products={products}
          customers={customers}
          billTemplate={billTemplate}
          onCreateChallan={async (input: ChallanInput) => {
            const c = await createChallan(uid, input);
            setChallans((prev) => [c, ...prev]);
            notify(`Saved challan ${c.challanNo}.`);
          }}
          onUpdateStatus={async (id, status) => {
            await updateChallanStatus(uid, id, { status });
            setChallans((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));
            notify(`Marked challan ${status}.`);
          }}
          onConvertToSale={handleConvertChallanToSale}
          onDeleteChallan={async (id) => {
            await deleteChallan(uid, id);
            setChallans((prev) => prev.filter((c) => c.id !== id));
            notify('Deleted challan.');
          }}
        />
      ) : activeSheet === 'recurring' ? (
        <RecurringSheet
          currency={currency}
          defaultTaxRate={profile?.taxRate ?? 13}
          dateMode={prefs.dateMode}
          templates={recurring}
          products={products}
          customers={customers}
          onCreateTemplate={async (input: RecurringInvoiceInput) => {
            const c = await createRecurringInvoice(uid, input);
            setRecurring((prev) =>
              [...prev, c].sort((a, b) => a.nextRunDate.localeCompare(b.nextRunDate) || a.templateName.localeCompare(b.templateName))
            );
            notify(`Saved recurring template "${c.templateName}".`);
          }}
          onToggleActive={async (tpl) => {
            const active = !tpl.active;
            await updateRecurringInvoice(uid, tpl.id, { active });
            setRecurring((prev) => prev.map((r) => (r.id === tpl.id ? { ...r, active } : r)));
            notify(active ? `Resumed "${tpl.templateName}".` : `Paused "${tpl.templateName}".`);
          }}
          onGenerateInvoice={handleGenerateRecurringSale}
          onDeleteTemplate={async (id) => {
            await deleteRecurringInvoice(uid, id);
            setRecurring((prev) => prev.filter((r) => r.id !== id));
            notify('Deleted recurring template.');
          }}
        />
      ) : activeSheet === 'purchases' ? (
        <PurchasesSheet
          currency={currency}
          defaultTaxRate={profile?.taxRate ?? 13}
          purchases={purchases}
          purchaseReturns={purchaseReturns}
          products={products}
          suppliers={suppliers}
          accounts={accounts}
          restockDueCount={restockDueCount}
          onOpenRestockReminders={() => setShowRestockReminders(true)}
          onAddPurchase={handleAddPurchase}
          onUpdatePurchaseStatus={handleUpdatePurchaseStatus}
          onDeletePurchase={handleDeletePurchase}
          onCreatePurchaseReturn={handleCreatePurchaseReturn}
          onDeletePurchaseReturn={handleDeletePurchaseReturn}
          onActiveCellChange={setActiveCell}
        />
      ) : activeSheet === 'expenses' ? (
        <ExpensesSheet
          currency={currency}
          expenses={expenses}
          onAddExpense={async (input) => {
            const c = await createExpense(uid, input);
            setExpenses((prev) => [c, ...prev]);
            notify(`Logged expense ${c.refNo}.`);
          }}
          onUpdateExpense={async (id, patch) => {
            await updateExpense(uid, id, patch);
            setExpenses((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
          }}
          onDeleteExpense={async (exp) => {
            await deleteExpense(uid, exp.id);
            setExpenses((prev) => prev.filter((e) => e.id !== exp.id));
            logAudit({
              action: 'DELETE_RECORD',
              entityType: 'Expense',
              refNo: exp.refNo,
              summary: `Deleted expense ${exp.category}: ${exp.description}`,
              amount: exp.amount,
              date: todayIso(),
            });
            notify(`Deleted expense ${exp.refNo}.`);
          }}
          onActiveCellChange={setActiveCell}
        />
      ) : activeSheet === 'customers' ? (
        <CustomersSheet
          currency={currency}
          customers={customers}
          overdueSmsDueCount={overdueSmsDueCount}
          onOpenSmsReminders={() => setShowSmsReminders(true)}
          onAdd={async (input) => {
            const c = await createCustomer(uid, input);
            setCustomers((prev) => [...prev, c].sort((a, b) => a.name.localeCompare(b.name)));
            notify(`Added customer ${c.name}.`);
          }}
          onUpdate={async (id, patch) => {
            await updateCustomer(uid, id, patch);
            setCustomers((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
          }}
          onDelete={async (c) => {
            await deleteCustomer(uid, c.id);
            setCustomers((prev) => prev.filter((x) => x.id !== c.id));
            notify(`Deleted customer ${c.name}.`);
          }}
          onOpenLedger={(partyType, partyId) => setLedgerModal({ partyType, partyId })}
          onActiveCellChange={setActiveCell}
        />
      ) : activeSheet === 'suppliers' ? (
        <SuppliersSheet
          shopName={shopName}
          currency={currency}
          suppliers={suppliers}
          products={products}
          restockDueCount={restockDueCount}
          onOpenRestockReminders={() => setShowRestockReminders(true)}
          onAdd={async (input) => {
            const s = await createSupplier(uid, input);
            setSuppliers((prev) => [...prev, s].sort((a, b) => a.name.localeCompare(b.name)));
            notify(`Added supplier ${s.name}.`);
          }}
          onUpdate={async (id, patch) => {
            await updateSupplier(uid, id, patch);
            setSuppliers((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
          }}
          onDelete={async (s) => {
            await deleteSupplier(uid, s.id);
            setSuppliers((prev) => prev.filter((x) => x.id !== s.id));
            notify(`Deleted supplier ${s.name}.`);
          }}
          onOpenLedger={(partyType, partyId) => setLedgerModal({ partyType, partyId })}
          onActiveCellChange={setActiveCell}
        />
      ) : activeSheet === 'payments' ? (
        <PaymentsSheet
          currency={currency}
          dateMode={prefs.dateMode}
          payments={payments}
          onOpenRecordPayment={(type) => setPaymentModal({ type })}
          onDeletePayment={async (p) => {
            await deletePayment(uid, p.id);
            setPayments((prev) => prev.filter((x) => x.id !== p.id));
            logAudit({
              action: 'DELETE_RECORD',
              entityType: 'Payment',
              refNo: p.refNo,
              summary: `Deleted ${p.type} payment for ${p.partyName}`,
              amount: p.amount,
              date: todayIso(),
            });
            notify(`Deleted payment ${p.refNo}.`);
          }}
        />
      ) : activeSheet === 'cheques' ? (
        <ChequesSheet
          currency={currency}
          dateMode={prefs.dateMode}
          cheques={cheques}
          customers={customers}
          suppliers={suppliers}
          accounts={accounts}
          onCreateCheque={handleCreateCheque}
          onUpdateChequeStatus={handleUpdateChequeStatus}
          onDeleteCheque={handleDeleteCheque}
        />
      ) : activeSheet === 'deposits' ? (
        <DepositsSheet
          currency={currency}
          dateMode={prefs.dateMode}
          deposits={deposits}
          customers={customers}
          accounts={accounts}
          onCreateDeposit={handleCreateDeposit}
          onApplyDeposit={handleApplyDeposit}
          onRefundDeposit={handleRefundDeposit}
          onDeleteDeposit={handleDeleteDeposit}
        />
      ) : activeSheet === 'accounts' ? (
        <AccountsSheet
          currency={currency}
          dateMode={prefs.dateMode}
          accounts={accounts}
          payments={payments}
          sales={sales}
          expenses={expenses}
          cheques={cheques}
          deposits={deposits}
          salesReturns={salesReturns}
          purchaseReturns={purchaseReturns}
          onCreateAccount={async (input: AccountInput) => {
            const acc = await createAccount(uid, input);
            setAccounts((prev) => [...prev, acc].sort((a, b) => a.name.localeCompare(b.name)));
            notify(`Added account ${acc.name}.`);
          }}
          onDeleteAccount={async (id) => {
            await deleteAccount(uid, id);
            setAccounts((prev) => prev.filter((a) => a.id !== id));
            notify('Deleted account.');
          }}
          onTransfer={async (from, to, amt) => {
            const res = await transferBetweenAccounts(uid, from, to, amt);
            setAccounts((prev) =>
              prev.map((a) =>
                a.id === from.id
                  ? { ...a, balance: res.fromBalance }
                  : a.id === to.id
                  ? { ...a, balance: res.toBalance }
                  : a
              )
            );
            notify(`Transferred funds to ${to.name}.`);
          }}
        />
      ) : activeSheet === 'journals' ? (
        <JournalsSheet
          currency={currency}
          dateMode={prefs.dateMode}
          periodLockDate={prefs.periodLockDate}
          journals={journals}
          accounts={accounts}
          products={products}
          sales={sales}
          purchases={purchases}
          expenses={expenses}
          customers={customers}
          suppliers={suppliers}
          payrollRuns={payrollRuns}
          onCreateJournal={async (input: JournalEntryInput) => {
            const j = await createJournalEntry(uid, input);
            setJournals((prev) => [j, ...prev]);
            logAudit({
              action: 'JOURNAL_POST',
              entityType: 'Journal',
              refNo: j.voucherNo,
              summary: `Posted journal: ${j.narration}`,
              amount: j.totalDebit,
              date: j.date || todayIso(),
            });
            notify(`Posted journal ${j.voucherNo}.`);
          }}
          onDeleteJournal={async (id) => {
            const target = journals.find((j) => j.id === id);
            await deleteJournalEntry(uid, id);
            setJournals((prev) => prev.filter((j) => j.id !== id));
            logAudit({
              action: 'DELETE_RECORD',
              entityType: 'Journal',
              refNo: target?.voucherNo || id,
              summary: `Deleted journal voucher ${target?.voucherNo || ''}`.trim(),
              amount: target?.totalDebit ?? 0,
              date: todayIso(),
            });
            notify('Deleted journal voucher.');
          }}
          onNotify={notify}
        />
      ) : activeSheet === 'bill-designer' ? (
        <BillDesignerSheet
          shopName={shopName}
          currency={currency}
          dateMode={prefs.dateMode}
          template={billTemplate}
          sales={sales}
          customers={customers}
          onSaveTemplate={async (next) => {
            const saved = await saveBillTemplate(uid, next);
            setBillTemplate(saved);
            notify('Bill design & QR card saved.');
          }}
        />
      ) : activeSheet === 'storefront' ? (
        storefrontDraft ? (
          <StorefrontBuilderSheet
            draft={storefrontDraft}
            products={products}
            billTemplate={billTemplate}
            onSaveDraft={async (next) => {
              const saved = await saveStorefrontDraft(uid, next);
              setStorefrontDraft(saved);
            }}
            onPublish={async (next) => {
              const { draft: published, syncedCount } = await publishStorefront(uid, next, products);
              setStorefrontDraft(published);
              notify(`Web Shop published! Synced ${syncedCount} products.`);
              return syncedCount;
            }}
            onUnpublish={async (next) => {
              const saved = await unpublishStorefront(uid, next);
              setStorefrontDraft(saved);
            }}
            onNotify={notify}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center bg-slate-50 text-xs text-slate-500">
            Loading Storefront Builder...
          </div>
        )
      ) : activeSheet === 'online-orders' ? (
        <OnlineOrdersSheet
          shopName={shopName}
          slug={storefrontDraft?.slug || ''}
          isPublished={Boolean(storefrontDraft?.isPublished)}
          dateMode={prefs.dateMode}
          orders={onlineOrders}
          onOpenBuilder={() => setActiveSheet('storefront')}
          onUpdateStatus={async (orderId: string, status: OnlineOrderStatus) => {
            if (!storefrontDraft?.slug) return;
            const snap = onlineOrders.find((o) => o.id === orderId);
            await updateOnlineOrderStatus(storefrontDraft.slug, orderId, status, undefined, snap);
            notify(`Order marked ${status}.`);
          }}
          onConvertToSale={async (order: OnlineOrder) => {
            if (!storefrontDraft?.slug) return;
            const paymentMethod: PaymentMethod =
              order.paymentMethod === 'COD'
                ? 'Cash'
                : order.paymentMethod === 'Fonepay QR' ||
                    order.paymentMethod === 'eSewa' ||
                    order.paymentMethod === 'Khalti'
                  ? 'Digital Wallet'
                  : 'Cash';
            const lines: MultiSaleLineInput[] = order.items.map((it) => {
              const matched = products.find((p) => p.id === it.productId);
              return {
                productId: matched?.id || it.productId,
                sku: it.sku || matched?.sku || '',
                productName: it.name,
                qty: it.qty,
                unitPrice: it.unitPrice,
                unitCost: matched?.costPrice ?? 0,
                discount: 0,
                taxAmount: 0,
              };
            });
            const linkedCustomer = customers.find(
              (c) => c.phone && c.phone.replace(/[^\d]/g, '').endsWith(order.customerPhone.replace(/[^\d]/g, '').slice(-7))
            );
            const invoiceNo = nextInvoiceNo;
            const header: MultiSaleHeaderInput = {
              invoiceNo,
              date: order.dateAd,
              customerName: `${order.customerName} (${order.orderNo})`,
              paymentMethod,
              status: order.paymentMethod === 'COD' ? 'Pending' : 'Paid',
              paidAmount: order.paymentMethod === 'COD' ? 0 : order.total,
            };
            await handleCreateMultiSale(header, lines, { linkedCustomer });
            await updateOnlineOrderStatus(storefrontDraft.slug, order.id, 'Confirmed', invoiceNo, order);
            notify(`Converted ${order.orderNo} → Sale Bill ${invoiceNo}.`);
          }}
          onDeleteOrder={async (orderId: string) => {
            if (!storefrontDraft?.slug) return;
            const snap = onlineOrders.find((o) => o.id === orderId);
            await deleteOnlineOrder(storefrontDraft.slug, orderId, snap?.orderNo, snap?.customerPhone);
            notify('Online order removed.');
          }}
        />
      ) : activeSheet === 'staff' ? (
        <StaffRolesSheet
          currency={currency}
          accounts={accounts}
          staff={staff}
          staffAdvances={staffAdvances}
          payrollRuns={payrollRuns}
          activeRole={activeRole}
          onChangeActiveRole={handleChangeRole}
          onCreateStaff={async (input: StaffInput) => {
            const m = await createStaffMember(uid, input);
            setStaff((prev) => [...prev, m].sort((a, b) => a.name.localeCompare(b.name)));
            notify(`Added staff member ${m.name}.`);
          }}
          onUpdateStaff={async (id, patch) => {
            await updateStaffMember(uid, id, patch);
            setStaff((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
          }}
          onDeleteStaff={async (id) => {
            await deleteStaffMember(uid, id);
            setStaff((prev) => prev.filter((m) => m.id !== id));
            notify('Removed staff member.');
          }}
          onCreateAdvance={async (input: StaffAdvanceInput) => {
            const adv = await createStaffAdvance(uid, input);
            setStaffAdvances((prev) => [adv, ...prev]);
            notify(`Recorded advance ${adv.refNo}.`);
          }}
          onToggleAdvanceStatus={async (adv) => {
            const nextStatus = adv.status === 'Pending' ? 'Recovered' : 'Pending';
            await updateStaffAdvanceStatus(uid, adv.id, nextStatus, '');
            setStaffAdvances((prev) =>
              prev.map((a) => (a.id === adv.id ? { ...a, status: nextStatus, recoveredInRunId: '' } : a))
            );
            notify(`Marked advance ${adv.refNo} as ${nextStatus}.`);
          }}
          onDeleteAdvance={async (id) => {
            await deleteStaffAdvance(uid, id);
            setStaffAdvances((prev) => prev.filter((a) => a.id !== id));
            notify('Deleted salary advance.');
          }}
          onCreatePayrollRun={async (input: PayrollRunInput, advIds) => {
            const run = await createPayrollRun(uid, input, advIds);
            setPayrollRuns((prev) => [run, ...prev]);
            if (run.status === 'Paid' && advIds.length > 0) {
              setStaffAdvances((prev) =>
                prev.map((a) =>
                  advIds.includes(a.id) ? { ...a, status: 'Recovered', recoveredInRunId: run.id } : a
                )
              );
            }
            if (run.status === 'Paid') {
              logAudit({
                action: 'PAYROLL_PAID',
                entityType: 'Payroll',
                refNo: run.runNo,
                summary: `Paid payroll run ${run.periodBs} (${run.items.length} staff)`,
                amount: run.totalNet,
                date: todayIso(),
              });
            }
            notify(`Saved payroll run ${run.runNo}.`);
          }}
          onMarkPayrollPaid={async (run) => {
            await updatePayrollRunStatus(uid, run.id, 'Paid');
            setPayrollRuns((prev) => prev.map((r) => (r.id === run.id ? { ...r, status: 'Paid' } : r)));
            logAudit({
              action: 'PAYROLL_PAID',
              entityType: 'Payroll',
              refNo: run.runNo,
              summary: `Marked payroll paid (${run.periodBs}, ${run.items.length} staff)`,
              amount: run.totalNet,
              date: todayIso(),
            });
            notify(`Marked payroll ${run.runNo} as Paid.`);
          }}
          onDeletePayrollRun={async (id) => {
            const target = payrollRuns.find((r) => r.id === id);
            await deletePayrollRun(uid, id);
            setPayrollRuns((prev) => prev.filter((r) => r.id !== id));
            logAudit({
              action: 'DELETE_RECORD',
              entityType: 'Payroll',
              refNo: target?.runNo || id,
              summary: `Deleted payroll run ${target?.runNo || ''}`.trim(),
              amount: target?.totalNet ?? 0,
              date: todayIso(),
            });
            notify('Deleted payroll run.');
          }}
        />
      ) : (
        <FormulaSheet
          cells={scratchCells}
          metrics={metrics}
          onSaveCell={handleSaveScratchCell}
        />
      )}

      {showNewSale && (
        <NewSaleModal
          currency={currency}
          defaultTaxRate={profile?.taxRate ?? 13}
          defaultPriceTier={prefs.defaultPriceTier}
          preventOutOfStock={prefs.preventOutOfStock}
          products={products}
          customers={customers}
          accounts={accounts}
          nextInvoiceNo={nextInvoiceNo}
          onCreateMultiSale={async (h, l, o) => {
            await handleCreateMultiSale(h, l, o);
          }}
          onClose={() => setShowNewSale(false)}
        />
      )}

      {paymentModal && (
        <RecordPaymentModal
          initialType={paymentModal.type}
          initialPartyType={paymentModal.partyType}
          initialPartyId={paymentModal.partyId}
          initialPartyName={paymentModal.partyName}
          currency={currency}
          customers={customers}
          suppliers={suppliers}
          accounts={accounts}
          onSavePayment={handleSavePayment}
          onClose={() => setPaymentModal(null)}
        />
      )}

      {ledgerModal && (ledgerCustomer || ledgerSupplier) && (
        <PartyLedgerModal
          partyType={ledgerModal.partyType}
          customer={ledgerCustomer}
          supplier={ledgerSupplier}
          shopName={shopName}
          currency={currency}
          dateMode={prefs.dateMode}
          sales={sales}
          purchases={purchases}
          payments={payments}
          salesReturns={salesReturns}
          smsProviderPref={smsSettings.provider}
          onRecordSmsLog={async (entry: CreateSmsLogInput) => {
            const added = await recordSmsLogs(uid, [entry]);
            setSmsLogs((prev) => [...added, ...prev].slice(0, 150));
          }}
          onNotify={notify}
          onRecordPayment={(type, partyType, partyId, partyName) =>
            setPaymentModal({ type, partyType, partyId, partyName })
          }
          onClose={() => setLedgerModal(null)}
        />
      )}

      {showImport && (
        <ExcelImportModal
          onImportProducts={async (rows) => {
            const added = await batchImportProducts(uid, rows);
            setProducts((prev) => [...prev, ...added].sort((a, b) => a.sku.localeCompare(b.sku)));
            setActiveSheet('inventory');
            logAudit({
              action: 'BULK_IMPORT',
              entityType: 'Inventory',
              refNo: `${added.length} rows`,
              summary: `Bulk imported ${added.length} inventory SKUs`,
              amount: 0,
              date: todayIso(),
            });
            notify(`Imported ${added.length} inventory SKUs.`);
          }}
          onImportSales={async (rows) => {
            const added = await batchImportSales(uid, rows);
            setSales((prev) => [...added, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
            setActiveSheet('sales');
            logAudit({
              action: 'BULK_IMPORT',
              entityType: 'Sales',
              refNo: `${added.length} rows`,
              summary: `Bulk imported ${added.length} sales rows`,
              amount: added.reduce((a, s) => a + s.totalAmount, 0),
              date: todayIso(),
            });
            notify(`Imported ${added.length} sales rows.`);
          }}
          onImportExpenses={async (rows) => {
            const added = await batchImportExpenses(uid, rows);
            setExpenses((prev) => [...added, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
            setActiveSheet('expenses');
            logAudit({
              action: 'BULK_IMPORT',
              entityType: 'Expenses',
              refNo: `${added.length} rows`,
              summary: `Bulk imported ${added.length} expense rows`,
              amount: added.reduce((a, e) => a + e.amount, 0),
              date: todayIso(),
            });
            notify(`Imported ${added.length} expense rows.`);
          }}
          onImportCustomers={async (rows) => {
            const added = await batchImportCustomers(uid, rows);
            setCustomers((prev) => [...prev, ...added].sort((a, b) => a.name.localeCompare(b.name)));
            setActiveSheet('customers');
            logAudit({
              action: 'BULK_IMPORT',
              entityType: 'Customers',
              refNo: `${added.length} rows`,
              summary: `Bulk imported ${added.length} customers`,
              amount: added.reduce((a, c) => a + c.balanceDue, 0),
              date: todayIso(),
            });
            notify(`Imported ${added.length} customers.`);
          }}
          onImportSuppliers={async (rows) => {
            const added = await batchImportSuppliers(uid, rows);
            setSuppliers((prev) => [...prev, ...added].sort((a, b) => a.name.localeCompare(b.name)));
            setActiveSheet('suppliers');
            logAudit({
              action: 'BULK_IMPORT',
              entityType: 'Suppliers',
              refNo: `${added.length} rows`,
              summary: `Bulk imported ${added.length} suppliers`,
              amount: added.reduce((a, s) => a + s.balanceOwed, 0),
              date: todayIso(),
            });
            notify(`Imported ${added.length} suppliers.`);
          }}
          onImportPurchases={async (rows) => {
            const added = await batchImportPurchases(uid, rows);
            setPurchases((prev) => [...added, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
            setActiveSheet('purchases');
            logAudit({
              action: 'BULK_IMPORT',
              entityType: 'Purchases',
              refNo: `${added.length} rows`,
              summary: `Bulk imported ${added.length} purchase orders`,
              amount: added.reduce((a, p) => a + p.totalCost, 0),
              date: todayIso(),
            });
            notify(`Imported ${added.length} purchase rows.`);
          }}
          onClose={() => setShowImport(false)}
        />
      )}

      {showSettings && profile && (
        <SettingsModal
          profile={profile}
          prefs={prefs}
          onSave={async (updates, nextPrefs) => {
            await updateShopSettings(uid, updates);
            setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
            setPrefs(nextPrefs);
            try {
              localStorage.setItem(PREFS_KEY, JSON.stringify(nextPrefs));
            } catch {
              // Ignore storage restrictions
            }
            logAudit({
              action: 'SETTINGS_UPDATE',
              entityType: 'Settings',
              refNo: updates.currency,
              summary: `Updated shop settings for ${updates.shopName}`,
              amount: 0,
              date: todayIso(),
            });
            notify('Saved workbook settings.');
          }}
          onExportBackup={() => {
            const payload = buildWorkbookBackupPayload({
              shopName,
              profile,
              prefs,
              billTemplate,
              products,
              sales,
              salesReturns,
              purchases,
              purchaseReturns,
              expenses,
              customers,
              suppliers,
              payments,
              cheques,
              deposits,
              challans,
              recurring,
              estimates,
              accounts,
              stockAdjustments,
              journals,
              staff,
              staffAdvances,
              payrollRuns,
              tdsEntries,
              taxPayments,
              auditLogs,
            });
            downloadWorkbookBackupJson(payload);
            notify('Downloaded full JSON workbook backup.');
          }}
          onRestoreBackup={async (payload, onProgress) => {
            const res = await restoreWorkbookBackupToFirestore(uid, payload, onProgress);
            if (payload.prefs) {
              setPrefs(payload.prefs);
              try {
                localStorage.setItem(PREFS_KEY, JSON.stringify(payload.prefs));
              } catch {
                // Ignore storage restrictions
              }
            }
            await loadWorkbook(user);
            logAudit({
              action: 'BACKUP_RESTORE',
              entityType: 'Workbook',
              refNo: `${res.restoredCount} docs`,
              summary: `Restored ${res.restoredCount} records from JSON backup`,
              amount: 0,
              date: todayIso(),
            });
            notify(`Restored ${res.restoredCount} records from backup.`);
            return res;
          }}
          onOpenAuditLog={() => {
            setShowSettings(false);
            setShowAuditLog(true);
          }}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showAuditLog && (
        <AuditLogModal
          logs={auditLogs}
          currency={currency}
          onClose={() => setShowAuditLog(false)}
        />
      )}

      {pendingRoleUnlock && prefs.rolePinHash && (
        <RolePinModal
          targetRole={pendingRoleUnlock}
          expectedHash={prefs.rolePinHash}
          onSuccess={() => {
            const nextRole = pendingRoleUnlock;
            setPendingRoleUnlock(null);
            applyRoleSwitch(nextRole);
            createAuditLog(uid, {
              action: 'ROLE_UNLOCK',
              entityType: 'Role',
              refNo: nextRole,
              summary: `Unlocked ${nextRole} role view with PIN`,
              actorRole: nextRole,
              amount: 0,
              date: todayIso(),
            })
              .then((entry) => setAuditLogs((prev) => [entry, ...prev].slice(0, 200)))
              .catch(() => {});
          }}
          onClose={() => setPendingRoleUnlock(null)}
        />
      )}

      {showSearch && (
        <GlobalSearchModal
          activeRole={activeRole}
          products={products}
          sales={sales}
          purchases={purchases}
          customers={customers}
          suppliers={suppliers}
          onSelectSheet={setActiveSheet}
          onClose={() => setShowSearch(false)}
        />
      )}

      {showRestockReminders && (
        <RestockRemindersModal
          shopName={shopName}
          currency={currency}
          products={products}
          suppliers={suppliers}
          existingPoCount={purchases.length}
          settings={restockSettings}
          logs={restockLogs}
          onSaveSettings={(next) => {
            setRestockSettings(next);
            saveRestockSettings(uid, next);
            notify('रिमाइन्डर नियम सेभ भयो।');
          }}
          onRecordLog={(entry) => {
            setRestockLogs((prev) => {
              const next = [entry, ...prev].slice(0, 100);
              saveRestockLogs(uid, next);
              return next;
            });
          }}
          onClearLogs={() => {
            setRestockLogs([]);
            saveRestockLogs(uid, []);
            notify('रिमाइन्डर इतिहास सफा भयो।');
          }}
          onCreatePurchaseOrder={handleAddPurchase}
          onNotify={notify}
          onClose={() => setShowRestockReminders(false)}
        />
      )}

      {showSmsReminders && (
        <SmsRemindersModal
          shopName={shopName}
          currency={currency}
          customers={customers}
          sales={sales}
          settings={smsSettings}
          logs={smsLogs}
          onSaveSettings={async (next) => {
            const saved = await saveSmsSettings(uid, next);
            setSmsSettings(saved);
          }}
          onRecordLogs={async (entries) => {
            const added = await recordSmsLogs(uid, entries);
            setSmsLogs((prev) => [...added, ...prev].slice(0, 150));
          }}
          onDeleteLog={async (logId) => {
            await deleteSmsLog(uid, logId);
            setSmsLogs((prev) => prev.filter((l) => l.id !== logId));
            notify('SMS इतिहास हटाइयो।');
          }}
          onClearLogs={async () => {
            await clearAllSmsLogs(
              uid,
              smsLogs.map((l) => l.id)
            );
            setSmsLogs([]);
            notify('SMS इतिहास सफा भयो।');
          }}
          onNotify={notify}
          onClose={() => setShowSmsReminders(false)}
        />
      )}

      {toast && (
        <div
          role="status"
          className="no-print fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-3.5 py-2 rounded-md shadow-lg"
        >
          {toast}
        </div>
      )}
    </WorkbookShell>
  );
}

export default function App() {
  const shopSlug = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return (params.get('shop') || '').trim().toLowerCase();
  }, []);

  if (shopSlug) {
    return (
      <ErrorBoundary>
        <LanguageProvider>
          <PublicWebShop slug={shopSlug} />
        </LanguageProvider>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <LanguageProvider>
        <RetailErpApp />
      </LanguageProvider>
    </ErrorBoundary>
  );
}
