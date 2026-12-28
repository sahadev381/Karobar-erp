import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  GripVertical,
  ImagePlus,
  Layers,
  Monitor,
  Palette,
  Plus,
  Printer,
  QrCode,
  Search,
  Smartphone,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  BillTemplate,
  formatMoney,
  getProductPriceForTier,
  PRICE_TIERS,
  PriceTier,
  Product,
} from '../types/erp';
import {
  ACCENT_SWATCHES,
  BLOCK_CATALOG,
  CouponType,
  createDefaultBlock,
  getShareableStorefrontUrl,
  normalizeCouponCode,
  PublicCatalogItem,
  STOREFRONT_LIMITS,
  StorefrontBlock,
  StorefrontBlockType,
  StorefrontCoupon,
  StorefrontDraft,
  StorefrontFontStyle,
  StorefrontThemePreset,
} from '../types/storefront';
import {
  deleteStorefrontCoupon,
  listOwnerCoupons,
  saveStorefrontCoupon,
} from '../lib/storefrontService';
import { formatBytes, resizeBannerImage } from '../lib/imageResize';
import { StorefrontBlockRenderer } from './StorefrontBlockRenderer';
import { useLanguage } from '../context/LanguageContext';

interface StorefrontBuilderSheetProps {
  draft: StorefrontDraft;
  products: Product[];
  billTemplate: BillTemplate;
  onSaveDraft: (next: StorefrontDraft) => Promise<void>;
  onPublish: (next: StorefrontDraft) => Promise<number>;
  onUnpublish: (next: StorefrontDraft) => Promise<void>;
  onNotify: (msg: string) => void;
}

export function StorefrontBuilderSheet({
  draft: initialDraft,
  products,
  billTemplate,
  onSaveDraft,
  onPublish,
  onUnpublish,
  onNotify,
}: StorefrontBuilderSheetProps) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState<StorefrontDraft>(initialDraft);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(
    initialDraft.blocks[1]?.id || initialDraft.blocks[0]?.id || null
  );
  const [inspectorTab, setInspectorTab] = useState<'block' | 'theme'>('block');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [mobilePane, setMobilePane] = useState<'blocks' | 'preview' | 'settings'>('preview');
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showCatalogModal, setShowCatalogModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showCouponsModal, setShowCouponsModal] = useState(false);
  const [coupons, setCoupons] = useState<StorefrontCoupon[]>([]);
  const [loadingCoupons, setLoadingCoupons] = useState(false);
  const [savingCoupon, setSavingCoupon] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [couponType, setCouponType] = useState<CouponType>('percent');
  const [couponValue, setCouponValue] = useState('10');
  const [couponMinOrder, setCouponMinOrder] = useState('500');
  const [couponExpiresAt, setCouponExpiresAt] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [dragBlockId, setDragBlockId] = useState<string | null>(null);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const saveTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync only when initial slug/owner switches cleanly
  useEffect(() => {
    setDraft(initialDraft);
  }, [initialDraft.ownerId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Debounced draft auto-save (never writes on every keystroke)
  useEffect(() => {
    if (!dirty) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(async () => {
      setSavingDraft(true);
      try {
        await onSaveDraft(draft);
        setDirty(false);
      } catch {
        // Error surfaced cleanly via toast
      } finally {
        setSavingDraft(false);
      }
    }, 1200);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [draft, dirty, onSaveDraft]);

  const updateDraft = (updater: (prev: StorefrontDraft) => StorefrontDraft) => {
    setDraft((prev) => updater(prev));
    setDirty(true);
  };

  const shareUrl = useMemo(() => getShareableStorefrontUrl(draft.slug), [draft.slug]);

  useEffect(() => {
    if (!showShareModal) return;
    QRCode.toDataURL(shareUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [showShareModal, shareUrl]);

  // Project live inventory into preview items
  const previewItems: PublicCatalogItem[] = useMemo(() => {
    const hidden = new Set(draft.hiddenProductIds || []);
    const featured = new Set(draft.featuredProductIds || []);
    return products
      .filter((p) => !hidden.has(p.id))
      .map((p) => {
        const price = getProductPriceForTier(p, draft.priceTier);
        return {
          id: p.id,
          productId: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category || 'General',
          unit: p.unit || 'pcs',
          price,
          compareAtPrice: typeof p.mrpPrice === 'number' && p.mrpPrice > price ? p.mrpPrice : 0,
          inStock: p.stockQty > 0,
          stockQty: Math.max(0, Math.floor(p.stockQty)),
          imageDataUrl: p.imageDataUrl || '',
          shortDescription: draft.productDescriptions[p.id] || '',
          featured: featured.has(p.id),
        };
      });
  }, [products, draft.hiddenProductIds, draft.featuredProductIds, draft.priceTier, draft.productDescriptions]);

  const selectedBlock = draft.blocks.find((b) => b.id === selectedBlockId) || null;

  const updateBlockContent = (
    blockId: string,
    patch: Partial<StorefrontBlock['content']>
  ) => {
    updateDraft((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) =>
        b.id === blockId ? { ...b, content: { ...b.content, ...patch } } : b
      ),
    }));
  };

  const handleMoveBlock = (blockId: string, dir: -1 | 1) => {
    updateDraft((prev) => {
      const idx = prev.blocks.findIndex((b) => b.id === blockId);
      if (idx === -1) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.blocks.length) return prev;
      const next = [...prev.blocks];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return { ...prev, blocks: next };
    });
  };

  const handleDropBlock = (targetId: string) => {
    if (!dragBlockId || dragBlockId === targetId) {
      setDragBlockId(null);
      return;
    }
    updateDraft((prev) => {
      const from = prev.blocks.findIndex((b) => b.id === dragBlockId);
      const to = prev.blocks.findIndex((b) => b.id === targetId);
      if (from === -1 || to === -1) return prev;
      const next = [...prev.blocks];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return { ...prev, blocks: next };
    });
    setDragBlockId(null);
  };

  const handleDuplicateBlock = (blockId: string) => {
    if (draft.blocks.length >= STOREFRONT_LIMITS.maxBlocks) {
      onNotify(`Maximum ${STOREFRONT_LIMITS.maxBlocks} sections allowed.`);
      return;
    }
    updateDraft((prev) => {
      const idx = prev.blocks.findIndex((b) => b.id === blockId);
      if (idx === -1) return prev;
      const orig = prev.blocks[idx];
      const copy: StorefrontBlock = {
        ...orig,
        id: `${orig.type}-${Math.random().toString(36).slice(2, 7)}`,
        content: { ...orig.content },
      };
      const next = [...prev.blocks];
      next.splice(idx + 1, 0, copy);
      setSelectedBlockId(copy.id);
      return { ...prev, blocks: next };
    });
  };

  const handleToggleVisible = (blockId: string) => {
    updateDraft((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) => (b.id === blockId ? { ...b, visible: !b.visible } : b)),
    }));
  };

  const handleDeleteBlock = (blockId: string) => {
    if (draft.blocks.length <= 1) {
      onNotify('Keep at least one section on your storefront.');
      return;
    }
    updateDraft((prev) => {
      const next = prev.blocks.filter((b) => b.id !== blockId);
      if (selectedBlockId === blockId) {
        setSelectedBlockId(next[0]?.id || null);
      }
      return { ...prev, blocks: next };
    });
  };

  const handleAddBlock = (type: StorefrontBlockType) => {
    if (draft.blocks.length >= STOREFRONT_LIMITS.maxBlocks) {
      onNotify(`Maximum ${STOREFRONT_LIMITS.maxBlocks} sections allowed.`);
      return;
    }
    const created = createDefaultBlock(type, draft.shopName, billTemplate);
    updateDraft((prev) => ({
      ...prev,
      blocks: [...prev.blocks, created],
    }));
    setSelectedBlockId(created.id);
    setInspectorTab('block');
    setMobilePane('settings');
    setShowAddMenu(false);
  };

  const handleBannerUpload = async (file: File) => {
    if (!selectedBlock || selectedBlock.type !== 'hero') return;
    setUploadingBanner(true);
    try {
      const res = await resizeBannerImage(file);
      updateBlockContent(selectedBlock.id, { imageDataUrl: res.dataUrl });
      onNotify(
        `Banner optimized (${formatBytes(res.originalBytes)} → ${formatBytes(res.compressedBytes)}).`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to process banner image.');
    } finally {
      setUploadingBanner(false);
    }
  };

  const handlePublish = async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    setPublishing(true);
    try {
      const count = await onPublish(draft);
      setDraft((prev) => ({ ...prev, isPublished: true, lastSyncedCount: count }));
      setDirty(false);
      setShowShareModal(true);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not publish storefront.');
    } finally {
      setPublishing(false);
    }
  };

  const handleUnpublish = async () => {
    setPublishing(true);
    try {
      await onUnpublish(draft);
      setDraft((prev) => ({ ...prev, isPublished: false }));
      setDirty(false);
      onNotify('Storefront set back to Draft.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not unpublish storefront.');
    } finally {
      setPublishing(false);
    }
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      onNotify('Shop link copied to clipboard.');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onNotify('Select and copy the URL manually.');
    }
  };

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      `${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(q)
    );
  }, [products, catalogSearch]);

  const toggleHiddenProduct = (productId: string) => {
    updateDraft((prev) => {
      const set = new Set(prev.hiddenProductIds || []);
      if (set.has(productId)) set.delete(productId);
      else set.add(productId);
      return { ...prev, hiddenProductIds: Array.from(set) };
    });
  };

  const toggleFeaturedProduct = (productId: string) => {
    updateDraft((prev) => {
      const set = new Set(prev.featuredProductIds || []);
      if (set.has(productId)) set.delete(productId);
      else set.add(productId);
      return { ...prev, featuredProductIds: Array.from(set) };
    });
  };

  useEffect(() => {
    if (!showCouponsModal || !draft.slug) return;
    let active = true;
    setLoadingCoupons(true);
    listOwnerCoupons(draft.slug)
      .then((rows) => {
        if (active) setCoupons(rows);
      })
      .finally(() => {
        if (active) setLoadingCoupons(false);
      });
    return () => {
      active = false;
    };
  }, [showCouponsModal, draft.slug]);

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizeCouponCode(couponCode);
    const val = Number(couponValue);
    if (cleanCode.length < 3 || !Number.isFinite(val) || val <= 0) {
      onNotify(t('कृपया मान्य कुपन कोड र छुट मान लेख्नुहोस्।', 'Enter a valid coupon code (3+ chars) and discount value.'));
      return;
    }
    if (!draft.isPublished) {
      onNotify(t('कुपन थप्नुअघि वेब पसल प्रकाशित गर्नुहोस्।', 'Publish your storefront first before creating coupons.'));
      return;
    }
    setSavingCoupon(true);
    try {
      const saved = await saveStorefrontCoupon(draft.slug, draft.ownerId, {
        code: cleanCode,
        type: couponType,
        value: val,
        minOrder: Math.max(0, Number(couponMinOrder) || 0),
        active: true,
        expiresAt: couponExpiresAt,
      });
      setCoupons((prev) =>
        [...prev.filter((c) => c.code !== saved.code), saved].sort((a, b) => a.code.localeCompare(b.code))
      );
      setCouponCode('');
      setCouponExpiresAt('');
      onNotify(t(`कुपन ${saved.code} सेभ भयो।`, `Coupon ${saved.code} saved.`));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t('कुपन सेभ गर्न सकिएन।', 'Failed to save coupon.'));
    } finally {
      setSavingCoupon(false);
    }
  };

  const handleToggleCoupon = async (c: StorefrontCoupon) => {
    try {
      const saved = await saveStorefrontCoupon(draft.slug, draft.ownerId, {
        code: c.code,
        type: c.type,
        value: c.value,
        minOrder: c.minOrder,
        active: !c.active,
        expiresAt: c.expiresAt,
      });
      setCoupons((prev) => prev.map((it) => (it.code === saved.code ? saved : it)));
    } catch {
      onNotify(t('कुपन अपडेट गर्न सकिएन।', 'Could not update coupon.'));
    }
  };

  const handleDeleteCoupon = async (code: string) => {
    try {
      await deleteStorefrontCoupon(draft.slug, code);
      setCoupons((prev) => prev.filter((c) => c.code !== code));
      onNotify(t(`कुपन ${code} हटाइयो।`, `Coupon ${code} removed.`));
    } catch {
      onNotify(t('कुपन हटाउन सकिएन।', 'Could not delete coupon.'));
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-100">
      {/* Builder Top Toolbar */}
      <div className="bg-white border-b border-slate-200 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 text-xs min-w-0">
          <span className="font-semibold text-slate-900 whitespace-nowrap">{t('वेब पसल बिल्डर', 'Storefront Builder')}</span>
          <span className="text-slate-300">/</span>
          <span className="text-slate-500 truncate max-w-[160px]">{draft.shopName}</span>
          <span className="text-slate-300 hidden sm:inline">·</span>
          <span
            className={`hidden sm:inline text-[11px] font-medium whitespace-nowrap ${
              draft.isPublished ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {savingDraft
              ? t('ड्राफ्ट बचत हुँदै...', 'Saving draft...')
              : dirty
              ? t('बचत नभएको ड्राफ्ट', 'Unsaved draft')
              : draft.isPublished
              ? t('लाइभ', 'Live')
              : t('ड्राफ्ट', 'Draft')}
          </span>
        </div>

        {/* Center Desktop / Mobile Toggle */}
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md border border-slate-200">
          <button
            type="button"
            onClick={() => setPreviewDevice('desktop')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              previewDevice === 'desktop'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('डेस्कटप', 'Desktop')}</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewDevice('mobile')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              previewDevice === 'mobile'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('मोबाइल', 'Mobile')}</span>
          </button>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowCatalogModal(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{t('क्याटलग', 'Catalog')} ({previewItems.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCouponsModal(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            <Tag className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{t('कुपनहरू', 'Coupons')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{t('सेयर र QR', 'Share & QR')}</span>
          </button>
          <button
            type="button"
            disabled={publishing}
            onClick={handlePublish}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>
              {publishing
                ? t('प्रकाशित हुँदै...', 'Publishing...')
                : draft.isPublished
                ? t('लाइभ अद्यावधिक', 'Update Live')
                : t('प्रकाशित गर्नुहोस्', 'Publish')}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile segmented switcher */}
      <div className="lg:hidden shrink-0 grid grid-cols-3 bg-white border-b border-slate-200">
        {(
          [
            { id: 'blocks', label: t('ब्लकहरू', 'Blocks') },
            { id: 'preview', label: t('पूर्वावलोकन', 'Preview') },
            { id: 'settings', label: t('सेटिङ्स', 'Settings') },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobilePane(tab.id)}
            className={`min-h-[44px] px-2 text-xs font-semibold border-b-2 transition-colors ${
              mobilePane === tab.id
                ? 'border-[#107c41] text-[#0d6835] bg-[#f4fbf7]'
                : 'border-transparent text-slate-600'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 3-Column Studio Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left Sidebar: Page Blocks Outline */}
        <aside
          className={`w-full lg:w-[248px] bg-white lg:border-r border-slate-200 flex-col shrink-0 min-h-0 overflow-y-auto ${
            mobilePane === 'blocks' ? 'flex flex-1 lg:flex-initial' : 'hidden lg:flex'
          }`}
        >
          <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900">{t('पेज ब्लकहरू', 'Page Blocks')}</span>
            <span className="text-[11px] text-slate-400 font-mono tabular-nums">
              {draft.blocks.length}/{STOREFRONT_LIMITS.maxBlocks}
            </span>
          </div>

          <div className="p-2.5 space-y-1.5 flex-1 overflow-y-auto">
            {draft.blocks.map((block) => {
              const meta = BLOCK_CATALOG.find((c) => c.type === block.type);
              const active = selectedBlockId === block.id;
              return (
                <div
                  key={block.id}
                  draggable
                  onDragStart={() => setDragBlockId(block.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropBlock(block.id)}
                  onDragEnd={() => setDragBlockId(null)}
                  onClick={() => {
                    setSelectedBlockId(block.id);
                    setInspectorTab('block');
                    setMobilePane('settings');
                  }}
                  className={`flex items-center justify-between gap-2 px-2 py-2 rounded-md border text-xs cursor-pointer transition-colors ${
                    active
                      ? 'bg-emerald-50/70 border-[#107c41] text-slate-900'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  } ${!block.visible ? 'opacity-55' : ''}`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0 cursor-grab" />
                    <span className="font-medium truncate">
                      {meta?.label || block.type}
                    </span>
                  </div>
                  <button
                    type="button"
                    title={block.visible ? 'Hide' : 'Show'}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleVisible(block.id);
                    }}
                    className="p-0.5 text-slate-400 hover:text-slate-700 shrink-0"
                  >
                    {block.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                </div>
              );
            })}

            <div className="relative pt-1">
              <button
                type="button"
                onClick={() => setShowAddMenu((v) => !v)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-dashed border-slate-300 rounded-md"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('खण्ड थप्नुहोस्', 'Add Section')}
              </button>

              {showAddMenu && (
                <div className="mt-1.5 bg-white border border-slate-200 rounded-md shadow-lg p-1 space-y-0.5 z-30 relative">
                  {BLOCK_CATALOG.map((item) => (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() => handleAddBlock(item.type)}
                      className="w-full text-left px-2.5 py-2 rounded hover:bg-slate-50 transition-colors"
                    >
                      <div className="text-xs font-medium text-slate-900">{item.label}</div>
                      <div className="text-[11px] text-slate-500 leading-tight">{item.description}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* Center Canvas: Live Preview */}
        <main
          className={`flex-1 overflow-y-auto p-3 sm:p-6 justify-center items-start bg-slate-100 min-h-0 ${
            mobilePane === 'preview' ? 'flex' : 'hidden lg:flex'
          }`}
          onClick={() => setSelectedBlockId(null)}
        >
          <div
            className={`bg-white border border-slate-200 shadow-sm rounded-lg overflow-hidden transition-all duration-200 ${
              previewDevice === 'mobile' ? 'w-full max-w-[390px]' : 'w-full max-w-[1040px]'
            }`}
          >
            {/* Preview Top Bar */}
            <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
              <span className="text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
                {draft.shopName}
              </span>
              {previewDevice === 'desktop' && (
                <div className="hidden md:flex items-center gap-5 text-xs text-slate-500">
                  <span>Home</span>
                  <span>Shop</span>
                  <span>Categories</span>
                  <span>Contact</span>
                </div>
              )}
              <span className="text-xs font-medium text-slate-700 border border-slate-200 rounded px-2 py-1 whitespace-nowrap">
                Bag (0)
              </span>
            </div>

            <StorefrontBlockRenderer
              shopName={draft.shopName}
              tagline={draft.tagline}
              themePreset={draft.themePreset}
              fontStyle={draft.fontStyle}
              accentColor={draft.accentColor}
              showOutOfStock={draft.showOutOfStock}
              deliveryFee={draft.deliveryFee}
              freeDeliveryAbove={draft.freeDeliveryAbove}
              blocks={draft.blocks}
              items={previewItems}
              builderMode
              compactMobilePreview={previewDevice === 'mobile'}
              selectedBlockId={selectedBlockId}
              onSelectBlock={(id) => {
                setSelectedBlockId(id);
                setInspectorTab('block');
                setMobilePane('settings');
              }}
              onMoveBlock={handleMoveBlock}
              onDuplicateBlock={handleDuplicateBlock}
              onToggleBlockVisible={handleToggleVisible}
              onDeleteBlock={handleDeleteBlock}
            />
          </div>
        </main>

        {/* Right Inspector Panel */}
        <aside
          className={`w-full lg:w-[296px] bg-white lg:border-l border-slate-200 flex-col shrink-0 min-h-0 overflow-y-auto ${
            mobilePane === 'settings' ? 'flex flex-1 lg:flex-initial' : 'hidden lg:flex'
          }`}
        >
          <div className="p-2 border-b border-slate-200 flex gap-1 bg-slate-50/70">
            <button
              type="button"
              onClick={() => setInspectorTab('block')}
              className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors ${
                inspectorTab === 'block'
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('खण्ड', 'Section')}
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('theme')}
              className={`flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-xs font-semibold rounded transition-colors ${
                inspectorTab === 'theme'
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              {t('पसल र थिम', 'Store & Theme')}
            </button>
          </div>

          <div className="p-4 space-y-4 text-xs flex-1 overflow-y-auto">
            {inspectorTab === 'block' ? (
              selectedBlock ? (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="font-semibold text-slate-900 capitalize">
                      {BLOCK_CATALOG.find((c) => c.type === selectedBlock.type)?.label ||
                        selectedBlock.type}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteBlock(selectedBlock.id)}
                      className="text-slate-400 hover:text-rose-600 p-1"
                      title="Delete section"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {selectedBlock.type === 'announcement' && (
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Banner Message</label>
                      <textarea
                        rows={3}
                        maxLength={STOREFRONT_LIMITS.textMediumMax}
                        value={selectedBlock.content.message || ''}
                        onChange={(e) =>
                          updateBlockContent(selectedBlock.id, { message: e.target.value })
                        }
                        className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                      />
                    </div>
                  )}

                  {selectedBlock.type === 'hero' && (
                    <>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Headline</label>
                        <input
                          type="text"
                          maxLength={STOREFRONT_LIMITS.textShortMax}
                          value={selectedBlock.content.headline || ''}
                          onChange={(e) =>
                            updateBlockContent(selectedBlock.id, { headline: e.target.value })
                          }
                          className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Subtitle</label>
                        <textarea
                          rows={3}
                          maxLength={STOREFRONT_LIMITS.textMediumMax}
                          value={selectedBlock.content.subtitle || ''}
                          onChange={(e) =>
                            updateBlockContent(selectedBlock.id, { subtitle: e.target.value })
                          }
                          className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">CTA Button Text</label>
                        <input
                          type="text"
                          maxLength={40}
                          value={selectedBlock.content.ctaLabel || ''}
                          onChange={(e) =>
                            updateBlockContent(selectedBlock.id, { ctaLabel: e.target.value })
                          }
                          className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Layout</label>
                        <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 rounded-md">
                          {(['split', 'centered'] as const).map((lay) => (
                            <button
                              key={lay}
                              type="button"
                              onClick={() => updateBlockContent(selectedBlock.id, { heroLayout: lay })}
                              className={`py-1.5 text-xs font-medium capitalize rounded ${
                                (selectedBlock.content.heroLayout || 'split') === lay
                                  ? 'bg-white text-slate-900 shadow-sm'
                                  : 'text-slate-500'
                              }`}
                            >
                              {lay}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Banner Photo</label>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleBannerUpload(f);
                            e.target.value = '';
                          }}
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={uploadingBanner}
                            onClick={() => fileInputRef.current?.click()}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-slate-200 rounded-md hover:bg-slate-50 font-medium text-slate-700"
                          >
                            <ImagePlus className="w-3.5 h-3.5" />
                            {uploadingBanner ? 'Optimizing...' : 'Upload Image'}
                          </button>
                          {selectedBlock.content.imageDataUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                updateBlockContent(selectedBlock.id, { imageDataUrl: '' })
                              }
                              className="px-2.5 py-2 border border-slate-200 rounded-md text-rose-600 hover:bg-rose-50"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1">
                          Auto-resized to keep your shop fast on mobile data.
                        </p>
                      </div>
                    </>
                  )}

                  {selectedBlock.type === 'categories' && (
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Section Title</label>
                      <input
                        type="text"
                        maxLength={STOREFRONT_LIMITS.textShortMax}
                        value={selectedBlock.content.title || ''}
                        onChange={(e) =>
                          updateBlockContent(selectedBlock.id, { title: e.target.value })
                        }
                        className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                      />
                      <p className="text-[11px] text-slate-400 mt-1.5">
                        Categories sync automatically from your published Inventory items.
                      </p>
                    </div>
                  )}

                  {selectedBlock.type === 'products' && (
                    <>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Section Title</label>
                        <input
                          type="text"
                          maxLength={STOREFRONT_LIMITS.textShortMax}
                          value={selectedBlock.content.title || ''}
                          onChange={(e) =>
                            updateBlockContent(selectedBlock.id, { title: e.target.value })
                          }
                          className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Desktop Columns</label>
                        <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-md">
                          {([2, 3, 4] as const).map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => updateBlockContent(selectedBlock.id, { columns: c })}
                              className={`py-1.5 text-xs font-medium rounded ${
                                (selectedBlock.content.columns || 3) === c
                                  ? 'bg-white text-slate-900 shadow-sm'
                                  : 'text-slate-500'
                              }`}
                            >
                              {c} Col
                            </button>
                          ))}
                        </div>
                      </div>
                      <label className="flex items-center justify-between py-1 cursor-pointer">
                        <span className="text-slate-700 font-medium">Show Search Bar</span>
                        <input
                          type="checkbox"
                          checked={selectedBlock.content.showSearch !== false}
                          onChange={(e) =>
                            updateBlockContent(selectedBlock.id, { showSearch: e.target.checked })
                          }
                          className="accent-[#107c41] w-4 h-4"
                        />
                      </label>
                      <label className="flex items-center justify-between py-1 cursor-pointer">
                        <span className="text-slate-700 font-medium">Featured Items Only</span>
                        <input
                          type="checkbox"
                          checked={Boolean(selectedBlock.content.showFeaturedOnly)}
                          onChange={(e) =>
                            updateBlockContent(selectedBlock.id, {
                              showFeaturedOnly: e.target.checked,
                            })
                          }
                          className="accent-[#107c41] w-4 h-4"
                        />
                      </label>
                    </>
                  )}

                  {selectedBlock.type === 'story' && (
                    <>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Heading</label>
                        <input
                          type="text"
                          maxLength={STOREFRONT_LIMITS.textShortMax}
                          value={selectedBlock.content.title || ''}
                          onChange={(e) =>
                            updateBlockContent(selectedBlock.id, { title: e.target.value })
                          }
                          className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Shop Story</label>
                        <textarea
                          rows={5}
                          maxLength={STOREFRONT_LIMITS.textLongMax}
                          value={selectedBlock.content.body || ''}
                          onChange={(e) =>
                            updateBlockContent(selectedBlock.id, { body: e.target.value })
                          }
                          className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                        />
                      </div>
                    </>
                  )}

                  {selectedBlock.type === 'trust' && (
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Trust Points (one per line, max 6)
                      </label>
                      <textarea
                        rows={5}
                        value={(selectedBlock.content.items || []).join('\n')}
                        onChange={(e) =>
                          updateBlockContent(selectedBlock.id, {
                            items: e.target.value.split('\n').slice(0, 6),
                          })
                        }
                        className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                      />
                    </div>
                  )}

                  {selectedBlock.type === 'contact' && (
                    <>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Heading</label>
                        <input
                          type="text"
                          maxLength={STOREFRONT_LIMITS.textShortMax}
                          value={selectedBlock.content.title || ''}
                          onChange={(e) =>
                            updateBlockContent(selectedBlock.id, { title: e.target.value })
                          }
                          className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Address</label>
                        <input
                          type="text"
                          maxLength={STOREFRONT_LIMITS.addressMax}
                          value={selectedBlock.content.address || ''}
                          onChange={(e) =>
                            updateBlockContent(selectedBlock.id, { address: e.target.value })
                          }
                          className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Opening Hours</label>
                        <input
                          type="text"
                          maxLength={STOREFRONT_LIMITS.textShortMax}
                          value={selectedBlock.content.hours || ''}
                          onChange={(e) =>
                            updateBlockContent(selectedBlock.id, { hours: e.target.value })
                          }
                          className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Phone</label>
                        <input
                          type="text"
                          maxLength={STOREFRONT_LIMITS.phoneMax}
                          value={selectedBlock.content.phone || ''}
                          onChange={(e) =>
                            updateBlockContent(selectedBlock.id, { phone: e.target.value })
                          }
                          className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Email</label>
                        <input
                          type="email"
                          maxLength={STOREFRONT_LIMITS.emailMax}
                          value={selectedBlock.content.email || ''}
                          onChange={(e) =>
                            updateBlockContent(selectedBlock.id, { email: e.target.value })
                          }
                          className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                        />
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="py-10 text-center text-slate-500">
                  Click any section in the preview or sidebar to edit its text, photo, or layout.
                </div>
              )
            ) : (
              /* Store & Theme Tab */
              <div className="space-y-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Shop Name</label>
                  <input
                    type="text"
                    maxLength={STOREFRONT_LIMITS.shopNameMax}
                    value={draft.shopName}
                    onChange={(e) => updateDraft((p) => ({ ...p, shopName: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Public Shop Slug (URL)</label>
                  <input
                    type="text"
                    maxLength={STOREFRONT_LIMITS.slugMax}
                    value={draft.slug}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
                      }))
                    }
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none font-mono"
                  />
                  <p className="text-[10.5px] text-slate-400 mt-1 break-all">
                    ?shop={draft.slug}
                  </p>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1.5">Theme Preset</label>
                  <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-md">
                    {(['minimal', 'market', 'boutique'] as StorefrontThemePreset[]).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => updateDraft((p) => ({ ...p, themePreset: preset }))}
                        className={`py-1.5 text-xs font-medium capitalize rounded ${
                          draft.themePreset === preset
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-500'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1.5">Heading Style</label>
                  <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 rounded-md">
                    {([
                      { id: 'sans', label: 'Modern Sans' },
                      { id: 'editorial', label: 'Editorial Serif' },
                    ] as { id: StorefrontFontStyle; label: string }[]).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => updateDraft((p) => ({ ...p, fontStyle: f.id }))}
                        className={`py-1.5 text-xs font-medium rounded ${
                          draft.fontStyle === f.id
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-500'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1.5">Brand Accent Color</label>
                  <div className="flex flex-wrap items-center gap-2">
                    {ACCENT_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.name}
                        onClick={() => updateDraft((p) => ({ ...p, accentColor: sw.hex }))}
                        className={`w-7 h-7 rounded-md border flex items-center justify-center ${
                          draft.accentColor === sw.hex
                            ? 'border-slate-900 ring-2 ring-slate-200'
                            : 'border-slate-200'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      >
                        {draft.accentColor === sw.hex && <Check className="w-3.5 h-3.5 text-white" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      {t('स्टक मूल्य प्रकार', 'Inventory Price Tier')}
                    </label>
                    <select
                      value={draft.priceTier}
                      onChange={(e) =>
                        updateDraft((p) => ({ ...p, priceTier: e.target.value as PriceTier }))
                      }
                      className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white outline-none focus:border-[#107c41]"
                    >
                      {PRICE_TIERS.map((tierItem) => (
                        <option key={tierItem.id} value={tierItem.id}>
                          {tierItem.label} {t('दर', 'Rate')}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-slate-700 font-medium">Show Out-of-Stock Items</span>
                    <input
                      type="checkbox"
                      checked={draft.showOutOfStock}
                      onChange={(e) =>
                        updateDraft((p) => ({ ...p, showOutOfStock: e.target.checked }))
                      }
                      className="accent-[#107c41] w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-slate-700 font-medium">Allow WhatsApp Orders</span>
                    <input
                      type="checkbox"
                      checked={draft.allowWhatsappOrder}
                      onChange={(e) =>
                        updateDraft((p) => ({ ...p, allowWhatsappOrder: e.target.checked }))
                      }
                      className="accent-[#107c41] w-4 h-4"
                    />
                  </label>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">WhatsApp Number</label>
                    <input
                      type="text"
                      placeholder="98XXXXXXXX"
                      maxLength={STOREFRONT_LIMITS.phoneMax}
                      value={draft.whatsappNumber}
                      onChange={(e) =>
                        updateDraft((p) => ({ ...p, whatsappNumber: e.target.value }))
                      }
                      className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none font-mono"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Delivery Fee</label>
                      <input
                        type="number"
                        min={0}
                        value={draft.deliveryFee}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            deliveryFee: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Free Above</label>
                      <input
                        type="number"
                        min={0}
                        value={draft.freeDeliveryAbove}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            freeDeliveryAbove: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Delivery Areas (comma separated)
                    </label>
                    <input
                      type="text"
                      value={draft.deliveryAreas.join(', ')}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          deliveryAreas: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean)
                            .slice(0, STOREFRONT_LIMITS.maxDeliveryAreas),
                        }))
                      }
                      className="w-full px-2.5 py-2 border border-slate-200 rounded-md outline-none"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <p className="font-semibold text-slate-900">Checkout Payment Methods</p>
                  {([
                    { key: 'cod', label: 'Cash on Delivery (COD)' },
                    { key: 'fonepayQr', label: 'Fonepay QR Scan' },
                    { key: 'esewa', label: 'eSewa' },
                    { key: 'khalti', label: 'Khalti' },
                  ] as const).map((pm) => (
                    <label key={pm.key} className="flex items-center justify-between cursor-pointer">
                      <span className="text-slate-700">{pm.label}</span>
                      <input
                        type="checkbox"
                        checked={draft.paymentConfig[pm.key]}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            paymentConfig: {
                              ...p.paymentConfig,
                              [pm.key]: e.target.checked,
                            },
                          }))
                        }
                        className="accent-[#107c41] w-4 h-4"
                      />
                    </label>
                  ))}
                  <div className="pt-1">
                    <label className="block font-medium text-slate-700 mb-1">
                      Merchant QR / Wallet ID
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., 98XXXXXXXX / Fonepay Merchant ID"
                      maxLength={120}
                      value={draft.paymentConfig.qrPaymentId}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          paymentConfig: { ...p.paymentConfig, qrPaymentId: e.target.value },
                        }))
                      }
                      className="w-full px-2.5 py-2 border border-slate-200 rounded-md outline-none font-mono"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Catalog Visibility & Featured Modal */}
      {showCatalogModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{t('अनलाइन पसल क्याटलग', 'Online Store Catalog')}</h3>
                <p className="text-xs text-slate-500">
                  {t('खरिद मूल्य र आपूर्तिकर्ता विवरण कहिल्यै अनलाइन प्रकाशित हुँदैन।', 'Cost prices and supplier records are never published online.')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCatalogModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-2.5 border-b border-slate-100 bg-slate-50">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder={t('स्टक सामान खोज्नुहोस्...', 'Search inventory items...')}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {filteredCatalog.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  {t('खोज अनुसार कुनै सामान भेटिएन।', 'No inventory products match your search.')}
                </div>
              ) : (
                filteredCatalog.map((p) => {
                  const isHidden = (draft.hiddenProductIds || []).includes(p.id);
                  const isFeatured = (draft.featuredProductIds || []).includes(p.id);
                  const publicPrice = getProductPriceForTier(p, draft.priceTier);
                  return (
                    <div
                      key={p.id}
                      className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {p.imageDataUrl ? (
                          <img
                            src={p.imageDataUrl}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                            <ImagePlus className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{p.name}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {p.category || 'General'} · {formatMoney(publicPrice, 'NPR')} · Stock: {p.stockQty}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleFeaturedProduct(p.id)}
                          title={isFeatured ? 'Remove from featured' : 'Mark as featured'}
                          className={`p-1.5 rounded border transition-colors ${
                            isFeatured
                              ? 'bg-amber-50 border-amber-300 text-amber-600'
                              : 'bg-white border-slate-200 text-slate-400 hover:text-slate-700'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${isFeatured ? 'fill-amber-500' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleHiddenProduct(p.id)}
                          className={`px-2.5 py-1.5 text-[11px] font-semibold rounded border whitespace-nowrap ${
                            !isHidden
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : 'bg-slate-50 border-slate-200 text-slate-500'
                          }`}
                        >
                          {!isHidden ? 'Visible' : 'Hidden'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
              <span className="text-slate-500 tabular-nums">
                {previewItems.length} / {products.length} {t('सामान प्रकाशित हुनेछन्', 'products will be synced on Publish')}
              </span>
              <button
                type="button"
                onClick={() => setShowCatalogModal(false)}
                className="px-3.5 py-1.5 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
              >
                {t('सम्पन्न', 'Done')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share Link & Printable QR Standee Modal */}
      {showShareModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">{t('वेब पसल सेयर र QR स्ट्यान्डी', 'Share Web Shop & QR Standee')}</h3>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">{t('वेब पसल अवस्था', 'Storefront Status')}</span>
                <span
                  className={`font-semibold ${
                    draft.isPublished ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {draft.isPublished ? t('प्रकाशित र लाइभ', 'Published & Live') : t('ड्राफ्ट (सार्वजनिक भएको छैन)', 'Draft (Not Public Yet)')}
                </span>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('सेयर गर्ने लिङ्क', 'Shareable Link')}</label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    className="flex-1 px-2.5 py-2 border border-slate-200 rounded-md bg-slate-50 font-mono text-[11px] text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={handleCopyShareLink}
                    className="inline-flex items-center gap-1 px-3 py-2 border border-slate-200 rounded-md bg-white hover:bg-slate-50 font-medium text-slate-700 whitespace-nowrap"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedLink ? t('कपी भयो', 'Copied') : t('कपी', 'Copy')}
                  </button>
                </div>
              </div>

              {qrDataUrl && (
                <div className="border border-slate-200 rounded-lg p-5 text-center bg-slate-50 space-y-2 print:border-slate-900">
                  <p className="text-sm font-bold text-slate-900">{draft.shopName}</p>
                  <p className="text-[11px] text-slate-500">{t('अनलाइन हेर्न र अर्डर गर्न स्क्यान गर्नुहोस्', 'Scan to browse & order online')}</p>
                  <img
                    src={qrDataUrl}
                    alt={`QR code for ${draft.shopName}`}
                    className="w-40 h-40 mx-auto bg-white p-2 rounded border border-slate-200"
                  />
                  <p className="text-[11px] font-mono text-slate-500">{draft.slug}</p>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {t('वेब पसल खोल्नुहोस्', 'Open Web Shop')}
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {t('QR प्रिन्ट', 'Print QR')}
                </button>
              </div>

              {draft.isPublished && (
                <div className="pt-2 border-t border-slate-100 text-center">
                  <button
                    type="button"
                    disabled={publishing}
                    onClick={handleUnpublish}
                    className="text-xs text-rose-600 hover:underline font-medium"
                  >
                    {t('वेब पसल अस्थायी रूपमा अफलाइन राख्नुहोस्', 'Unpublish store (take offline temporarily)')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Promo Coupons Modal */}
      {showCouponsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-[#107c41]" />
                <h3 className="text-sm font-bold text-slate-900">
                  {t('प्रोमो कुपन कोडहरू', 'Promo Coupon Codes')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCouponsModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {!draft.isPublished && (
                <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-800">
                  {t(
                    'कुपनहरू सिर्जना गर्न पहिले वेब पसल प्रकाशित गर्नुहोस्।',
                    'Publish your storefront first to activate promo coupon codes.'
                  )}
                </div>
              )}

              <form onSubmit={handleSaveCoupon} className="space-y-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      {t('कुपन कोड', 'Code')}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={24}
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                      placeholder="SAVE10"
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white font-mono uppercase focus:border-[#107c41] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      {t('प्रकार', 'Type')}
                    </label>
                    <select
                      value={couponType}
                      onChange={(e) => setCouponType(e.target.value as CouponType)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white focus:border-[#107c41] outline-none"
                    >
                      <option value="percent">{t('प्रतिशत (%)', 'Percent (%)')}</option>
                      <option value="fixed">{t('निश्चित रकम (NRS)', 'Fixed Amount (NRS)')}</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      {couponType === 'percent' ? t('छुट %', 'Off %') : t('छुट NRS', 'Off NRS')}
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      max={couponType === 'percent' ? '100' : '100000'}
                      step="any"
                      value={couponValue}
                      onChange={(e) => setCouponValue(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white font-mono focus:border-[#107c41] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      {t('न्यूनतम अर्डर', 'Min Order')}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={couponMinOrder}
                      onChange={(e) => setCouponMinOrder(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white font-mono focus:border-[#107c41] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      {t('म्याद (ऐच्छिक)', 'Expires (opt)')}
                    </label>
                    <input
                      type="date"
                      value={couponExpiresAt}
                      onChange={(e) => setCouponExpiresAt(e.target.value)}
                      className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white font-mono focus:border-[#107c41] outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingCoupon || !draft.isPublished}
                  className="w-full py-2 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-50 rounded-md"
                >
                  {savingCoupon ? t('सेभ हुँदै...', 'Saving...') : t('कुपन सेभ गर्नुहोस्', 'Save Coupon')}
                </button>
              </form>

              <div className="space-y-2">
                {loadingCoupons ? (
                  <div className="py-6 text-center text-slate-400">{t('लोड हुँदै...', 'Loading coupons...')}</div>
                ) : coupons.length === 0 ? (
                  <div className="py-6 text-center text-slate-400">
                    {t('अहिलेसम्म कुनै कुपन कोड छैन।', 'No promo coupons created yet.')}
                  </div>
                ) : (
                  coupons.map((c) => (
                    <div
                      key={c.code}
                      className="px-3.5 py-2.5 border border-slate-200 rounded-lg flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900">{c.code}</span>
                          <span className={`text-[10.5px] font-semibold ${c.active ? 'text-emerald-700' : 'text-slate-400'}`}>
                            {c.active ? t('सक्रिय', 'Active') : t('बन्द', 'Paused')}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                          {c.type === 'percent' ? `${c.value}% off` : formatMoney(c.value, 'NPR') + ' off'}
                          {c.minOrder > 0 ? ` · min ${formatMoney(c.minOrder, 'NPR')}` : ''}
                          {c.expiresAt ? ` · exp ${c.expiresAt}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleCoupon(c)}
                          className="px-2 py-1 text-[11px] font-medium border border-slate-200 rounded hover:bg-slate-100"
                        >
                          {c.active ? t('रोक्नुहोस्', 'Pause') : t('चालु', 'Enable')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCoupon(c.code)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded"
                          aria-label={t('हटाउनुहोस्', 'Delete coupon')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
