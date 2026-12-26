import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, signOutUser } from './lib/firebase';
import {
  AccountInput,
  EstimateInput,
  MultiSaleHeaderInput,
  MultiSaleLineInput,
  PaymentInput,
  ProductInput,
  PurchaseInput,
  SalesReturnInput,
  StaffInput,
  batchImportExpenses,
  batchImportProducts,
  batchImportSales,
  createAccount,
  createCustomer,
  createEstimate,
  createExpense,
  createMultiItemSale,
  createPayment,
  createProduct,
  createPurchase,
  createSalesReturn,
  createStaffMember,
  createSupplier,
  deleteAccount,
  deleteCustomer,
  deleteEstimate,
  deleteExpense,
  deletePayment,
  deleteProduct,
  deletePurchase,
  deleteSale,
  deleteSalesReturn,
  deleteStaffMember,
  deleteSupplier,
  ensureShopProfile,
  fetchAllWorkbookData,
  fetchBillTemplate,
  saveBillTemplate,
  saveScratchCell,
  seedSampleRetailData,
  transferBetweenAccounts,
  updateCustomer,
  updateEstimateStatus,
  updateExpense,
  updateProduct,
  updatePurchaseStatus,
  updateSaleStatus,
  updateShopSettings,
  updateStaffMember,
  updateSupplier,
} from './lib/erpService';
import { exportFullWorkbook } from './lib/excelIO';
import {
  Account,
  BillTemplate,
  CurrencyCode,
  Customer,
  DEFAULT_SHOP_PREFS,
  Estimate,
  Expense,
  PartyType,
  Payment,
  PaymentDirection,
  PaymentMethod,
  PaymentStatus,
  Product,
  Purchase,
  PurchaseStatus,
  ROLE_ALLOWED_SHEETS,
  Sale,
  SalesReturn,
  SaleStatus,
  ScratchCell,
  SheetId,
  ShopPrefs,
  ShopProfile,
  StaffMember,
  StaffRole,
  Supplier,
  computeMetrics,
  createDefaultBillTemplate,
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
import { PosView } from './components/PosView';
import { InventorySheet } from './components/InventorySheet';
import { NewSaleModal, SalesSheet } from './components/SalesSheet';
import { EstimatesSheet } from './components/EstimatesSheet';
import { PurchasesSheet } from './components/PurchasesSheet';
import { ExpensesSheet } from './components/ExpensesSheet';
import { CustomersSheet, SuppliersSheet } from './components/PartiesSheet';
import { PaymentsSheet, RecordPaymentModal } from './components/PaymentsSheet';
import { AccountsSheet } from './components/AccountsSheet';
import { PartyLedgerModal } from './components/PartyLedgerModal';
import { BillDesignerSheet } from './components/BillDesignerSheet';
import { StorefrontBuilderSheet } from './components/StorefrontBuilderSheet';
import { OnlineOrdersSheet } from './components/OnlineOrdersSheet';
import { PublicWebShop } from './components/PublicWebShop';
import { FormulaSheet } from './components/FormulaSheet';
import { StaffRolesSheet } from './components/StaffRolesSheet';
import { ExcelImportModal } from './components/ExcelImportModal';
import { SettingsModal } from './components/SettingsModal';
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
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [estimates, setEstimates] = useState<Estimate[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [scratchCells, setScratchCells] = useState<ScratchCell[]>([]);
  const [billTemplate, setBillTemplate] = useState<BillTemplate>(() => createDefaultBillTemplate());
  const [storefrontDraft, setStorefrontDraft] = useState<StorefrontDraft | null>(null);
  const [onlineOrders, setOnlineOrders] = useState<OnlineOrder[]>([]);

  const [prefs, setPrefs] = useState<ShopPrefs>(loadPrefs);
  const [activeRole, setActiveRole] = useState<StaffRole>(loadActiveRole);
  const [activeSheet, setActiveSheet] = useState<SheetId>('dashboard');
  const [activeCell, setActiveCell] = useState<ActiveCellInfo | null>(null);

  const [showImport, setShowImport] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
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
      setExpenses(data.expenses);
      setCustomers(data.customers);
      setSuppliers(data.suppliers);
      setPayments(data.payments);
      setEstimates(data.estimates);
      setAccounts(data.accounts);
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
      setExpenses([]);
      setCustomers([]);
      setSuppliers([]);
      setPayments([]);
      setEstimates([]);
      setAccounts([]);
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

  const handleChangeRole = (nextRole: StaffRole) => {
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

  const sheetCounts: Partial<Record<SheetId, number>> = useMemo(
    () => ({
      inventory: products.length,
      sales: uniqueInvoiceCount,
      estimates: estimates.length,
      'online-orders': newOrderCount,
      purchases: purchases.length,
      expenses: expenses.length,
      customers: customers.length,
      suppliers: suppliers.length,
      payments: payments.length,
      accounts: accounts.length,
      staff: staff.length,
    }),
    [
      products.length,
      uniqueInvoiceCount,
      estimates.length,
      newOrderCount,
      purchases.length,
      expenses.length,
      customers.length,
      suppliers.length,
      payments.length,
      accounts.length,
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
  }): Promise<Customer> => {
    const cleanInput = {
      name: input.name.trim(),
      phone: input.phone.trim(),
      email: '',
      balanceDue: Math.max(0, Number(input.balanceDue) || 0),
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
    if (status === 'Voided' && sale.status !== 'Voided' && linked) {
      setProducts((prev) => prev.map((p) => (p.id === linked.id ? { ...p, stockQty: linked.stockQty + sale.qty } : p)));
    }
    notify(`Updated ${sale.invoiceNo} → ${status}.`);
  };

  const handleDeleteSale = async (sale: Sale) => {
    await deleteSale(uid, sale.id);
    setSales((prev) => prev.filter((s) => s.id !== sale.id));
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
          currency={currency}
          products={products}
          sales={sales}
          purchases={purchases}
          expenses={expenses}
          customers={customers}
          suppliers={suppliers}
          sampleSeeded={profile?.sampleSeeded ?? false}
          seeding={seeding}
          restockDueCount={restockDueCount}
          overdueSmsDueCount={overdueSmsDueCount}
          onOpenRestockReminders={() => setShowRestockReminders(true)}
          onOpenSmsReminders={() => setShowSmsReminders(true)}
          onSeedSample={handleSeedSample}
          onNavigate={setActiveSheet}
          onOpenNewSale={() => setShowNewSale(true)}
          onOpenImport={() => setShowImport(true)}
        />
      ) : activeSheet === 'daybook' ? (
        <DaybookSheet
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
        />
      ) : activeSheet === 'reports' ? (
        <ReportsView
          shopName={shopName}
          currency={currency}
          products={products}
          sales={sales}
          purchases={purchases}
          expenses={expenses}
          customers={customers}
          suppliers={suppliers}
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
        />
      ) : activeSheet === 'inventory' ? (
        <InventorySheet
          shopName={shopName}
          currency={currency}
          products={products}
          suppliers={suppliers}
          onAddProduct={handleAddProduct}
          onUpdateProduct={handleUpdateProduct}
          onDeleteProduct={handleDeleteProduct}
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
      ) : activeSheet === 'purchases' ? (
        <PurchasesSheet
          currency={currency}
          purchases={purchases}
          products={products}
          suppliers={suppliers}
          restockDueCount={restockDueCount}
          onOpenRestockReminders={() => setShowRestockReminders(true)}
          onAddPurchase={handleAddPurchase}
          onUpdatePurchaseStatus={handleUpdatePurchaseStatus}
          onDeletePurchase={handleDeletePurchase}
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
            notify(`Deleted payment ${p.refNo}.`);
          }}
        />
      ) : activeSheet === 'accounts' ? (
        <AccountsSheet
          currency={currency}
          accounts={accounts}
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
            await updateOnlineOrderStatus(storefrontDraft.slug, orderId, status);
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
            await updateOnlineOrderStatus(storefrontDraft.slug, order.id, 'Confirmed', invoiceNo);
            notify(`Converted ${order.orderNo} → Sale Bill ${invoiceNo}.`);
          }}
          onDeleteOrder={async (orderId: string) => {
            if (!storefrontDraft?.slug) return;
            await deleteOnlineOrder(storefrontDraft.slug, orderId);
            notify('Online order removed.');
          }}
        />
      ) : activeSheet === 'staff' ? (
        <StaffRolesSheet
          staff={staff}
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
            notify(`Imported ${added.length} inventory SKUs.`);
          }}
          onImportSales={async (rows) => {
            const added = await batchImportSales(uid, rows);
            setSales((prev) => [...added, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
            setActiveSheet('sales');
            notify(`Imported ${added.length} sales rows.`);
          }}
          onImportExpenses={async (rows) => {
            const added = await batchImportExpenses(uid, rows);
            setExpenses((prev) => [...added, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
            setActiveSheet('expenses');
            notify(`Imported ${added.length} expense rows.`);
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
            notify('Saved workbook settings.');
          }}
          onClose={() => setShowSettings(false)}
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
